import 'server-only';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList } from 'node:net';
import { z } from 'zod';
import { adminClient, authorize, type McpPrincipal } from './auth';
import { McpToolError } from './errors';
import { ProjectService } from './service';

const eventName = 'roomsketch.ai_edit_requested';
const callbackTimeout = 2500;
const uuid = z.string().uuid();
const projectFilter = z.object({ project_id: uuid }).strict();
const subscriptionInput = z.object({
  name: z.literal(eventName),
  arguments: projectFilter,
  delivery: z.object({ mode: z.literal('webhook'), url: z.string().url().max(2048),
    secret: z.string().regex(/^whsec_[A-Za-z0-9+/]+={0,2}$/).max(100).optional() }),
  cursor: z.string().nullable().optional(),
  ttlMs: z.number().int().positive().nullable().optional(),
});
const eventDefinition = {
  name: eventName,
  description: 'An owner requested an AI edit in a RoomSketch project. Read the request with get_edit_request, preview it, and ask the user before applying.',
  delivery: ['webhook'],
  inputSchema: z.toJSONSchema(projectFilter),
  payloadSchema: z.toJSONSchema(projectFilter.extend({ comment_id: uuid })),
};

const nonPublic = new BlockList();
for (const [network, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) nonPublic.addSubnet(network, bits);

export function eventsEnabled() {
  return process.env.MCP_EVENTS_ENABLED !== 'false';
}

function callbackUrl(raw: string) {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash ||
      !url.hostname.includes('.') || /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname))
    throw new Error('Callback must be a public HTTPS hostname.');
  return url;
}

async function postSigned(raw: string, key: Buffer, subscription: string, messageId: string, payload: object) {
  const url = callbackUrl(raw);
  const resolver = new Resolver({ timeout: callbackTimeout, tries: 1 });
  const addresses = await resolver.resolve4(url.hostname);
  if (!addresses.length || addresses.some(address => nonPublic.check(address)))
    throw new Error('Callback did not resolve to public addresses.');
  const body = JSON.stringify(payload);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', key).update(`${messageId}.${timestamp}.${body}`).digest('base64');
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    // Connect to the validated address and preserve the original TLS name. Never follow redirects.
    const wire = request({ host: addresses[0], servername: url.hostname, path: url.pathname + url.search,
      method: 'POST', agent: false, signal: AbortSignal.timeout(callbackTimeout), headers: {
        Host: url.hostname, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body),
        'webhook-id': messageId, 'webhook-timestamp': timestamp, 'webhook-signature': `v1,${signature}`,
        'X-MCP-Subscription-Id': subscription,
      } }, response => {
      let content = '';
      response.setEncoding('utf8');
      response.on('error', reject);
      response.on('data', chunk => {
        content += chunk;
        if (content.length > 4096) wire.destroy(new Error('Callback response too large.'));
      });
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body: content }));
    });
    wire.on('error', reject);
    wire.end(body);
  });
}

function subscriptionId(user: string, project: string, callback: string) {
  const hash = createHash('sha256').update(JSON.stringify([user, project, callback])).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export async function handleEditEvents(method: string, params: unknown, id: unknown, principal: McpPrincipal) {
  const rpc = { jsonrpc: '2.0', id: id ?? null };
  const fail = (code: number, message: string, reason?: string) => Response.json({
    ...rpc, error: { code, message, ...(reason && { data: { reason } }) },
  });
  if (!eventsEnabled() || !['events/list', 'events/subscribe', 'events/unsubscribe'].includes(method))
    return fail(-32601, 'Method not found.');
  if (!principal.scopes.includes('projects:read')) return fail(-32001, 'Project read access is required.');
  if (method === 'events/list') return Response.json({ ...rpc, result: { events: [eventDefinition] } });

  const parsed = subscriptionInput.safeParse(params);
  if (!parsed.success) return fail(-32602, 'Invalid event subscription.');
  const input = parsed.data;
  const project = input.arguments.project_id;
  let callback: string;
  try { callback = callbackUrl(input.delivery.url).href; }
  catch { return fail(-32602, 'Invalid HTTPS callback.'); }
  const subId = subscriptionId(principal.userId, project, callback);
  try {
    authorize(principal, 'projects:read', project);
    const db = adminClient();
    if (method === 'events/unsubscribe') {
      const { error } = await db.from('mcp_edit_subscriptions').delete().eq('id', subId).eq('user_id', principal.userId);
      if (error) throw error;
      return Response.json({ ...rpc, result: {} });
    }
    await new ProjectService(principal).get(project);
    const secret = input.delivery.secret;
    const key = secret ? Buffer.from(secret.slice(6), 'base64') : Buffer.alloc(0);
    if (!secret || key.length < 24 || key.length > 64) return fail(-32602, 'Invalid webhook signing secret.');
    const challenge = randomUUID();
    try {
      const response = await postSigned(callback, key, subId, `verify_${randomUUID()}`, { type: 'verification', challenge });
      const echo = JSON.parse(response.body).challenge;
      if (response.status < 200 || response.status >= 300 || typeof echo !== 'string' ||
          Buffer.byteLength(echo) !== challenge.length || !timingSafeEqual(Buffer.from(echo), Buffer.from(challenge)))
        return fail(-32015, 'Callback verification failed.', 'challenge_failed');
    } catch { return fail(-32015, 'Callback verification failed.', 'challenge_failed'); }
    const expires = new Date(Date.now() + Math.min(input.ttlMs ?? 604800000, 604800000)).toISOString();
    const { error } = await db.from('mcp_edit_subscriptions').upsert({
      id: subId, user_id: principal.userId, token_id: principal.tokenId, project_id: project,
      callback_url: callback, signing_secret: secret, expires_at: expires,
    });
    if (error) throw error;
    return Response.json({ ...rpc, result: { id: subId, refreshBefore: expires, cursor: null, truncated: false } });
  } catch (error) {
    if (error instanceof McpToolError && ['not_found', 'insufficient_scope'].includes(error.code))
      return fail(-32001, 'Project not found or not authorized.');
    return fail(-32603, 'RoomSketch event subscriptions are temporarily unavailable.');
  }
}

export async function deliverEditRequest(projectId: string, ownerId: string, commentId: string, timestamp: string) {
  if (!eventsEnabled()) return 'unavailable';
  const db = adminClient();
  const { data, error } = await db.from('mcp_edit_subscriptions')
    .select('id, callback_url, signing_secret, mcp_tokens!inner(user_id, scopes, project_ids, expires_at, revoked_at, oauth_refresh_expires_at)')
    .eq('project_id', projectId).eq('user_id', ownerId).eq('mcp_tokens.user_id', ownerId)
    .is('mcp_tokens.revoked_at', null).gt('expires_at', new Date().toISOString());
  if (error) return 'failed';
  const active = data.filter(row => {
    const token = Array.isArray(row.mcp_tokens) ? row.mcp_tokens[0] : row.mcp_tokens;
    return token?.scopes.includes('projects:read') && (!token.project_ids || token.project_ids.includes(projectId)) &&
      Math.max(Date.parse(token.expires_at), token.oauth_refresh_expires_at ? Date.parse(token.oauth_refresh_expires_at) : 0) > Date.now();
  });
  if (!active.length) return 'unsubscribed';
  const eventId = `edit_${commentId}`;
  const event = { eventId, name: eventName, timestamp, data: { project_id: projectId, comment_id: commentId }, cursor: null };
  const deliveries = await Promise.all(active.map(async sub => {
    const key = Buffer.from(sub.signing_secret.slice(6), 'base64');
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const { status } = await postSigned(sub.callback_url, key, sub.id, eventId, event);
        if (status >= 200 && status < 300) return true;
        if (status === 410) await db.from('mcp_edit_subscriptions').delete().eq('id', sub.id).eq('signing_secret', sub.signing_secret);
        if (status !== 429 && status < 500) return false;
      } catch { /* Retry a transient connection failure with the same event ID. */ }
      if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 250));
    }
    return false;
  }));
  return deliveries.every(Boolean) ? 'delivered' : deliveries.some(Boolean) ? 'partial' : 'failed';
}
