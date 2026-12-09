import { randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { adminClient, hashToken, newToken } from '@/mcp/auth';
import { OAUTH_ACCESS_SECONDS, OAUTH_ISSUER, OAUTH_ROTATING_ACCESS_SECONDS, connectorOAuthEnabled, oauthAvailable } from '@/mcp/oauth-metadata';
import { PUBLIC_MCP_ENDPOINT } from '@/mcp/public-endpoint';
import { resolveOAuthClient } from '@/mcp/oauth-clients';
import {
  authorizeRequest, exchangeSchema, matchesClientRedirect, newAuthorizationCode, oauthRedirect,
  pkceChallenge, readOAuthBody, refreshCredentials, refreshSchema, registerClient, registrationSchema, revocationSchema,
} from '@/mcp/oauth';

export const runtime = 'nodejs';

const headers = { 'Cache-Control': 'no-store', Pragma: 'no-cache', 'Access-Control-Allow-Origin': '*' };
const formType = 'application/x-www-form-urlencoded';
const oauthError = (error: string, status = 400, description?: string) =>
  Response.json({ error, error_description: description }, { status, headers });

export function OPTIONS(request: Request) {
  if (!oauthAvailable(request)) return new Response(null, { status: 404 });
  return new Response(null, { status: 204, headers: {
    ...headers, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type',
  } });
}

export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
  if (!oauthAvailable(request)) return oauthError('temporarily_unavailable', 503);
  const { action } = await context.params;
  try {
    switch (action) {
      case 'register': return await register(request);
      case 'token': return await exchange(request);
      case 'revoke': return await revoke(request);
      case 'consent': return await consent(request);
      default: return new Response(null, { status: 404 });
    }
  } catch {
    return oauthError('temporarily_unavailable', 503, 'RoomSketch authorization is temporarily unavailable.');
  }
}

async function register(request: Request) {
  const input = registrationSchema.safeParse(await readOAuthBody(request, 'application/json'));
  if (!input.success) return oauthError('invalid_client_metadata', 400, 'Use an allowed RoomSketch connector callback URI.');
  const { redirect_uris, client_name } = input.data;
  const connectors = connectorOAuthEnabled();
  let id: string;
  if (connectors) {
    id = `rsmcp_client_${randomBytes(32).toString('base64url')}`;
    const ip = process.env.VERCEL === '1' ? request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() : undefined;
    const { data, error } = await adminClient().rpc('mcp_register_oauth_client', {
      p_id: id, p_name: client_name ?? null, p_redirects: redirect_uris,
      p_bucket: hashToken(ip && isIP(ip) ? ip : 'unknown'),
    });
    if (error) throw error;
    if (!data) {
      return Response.json({ error: 'slow_down' }, { status: 429, headers: { ...headers, 'Retry-After': '300' } });
    }
  } else id = registerClient({ redirect_uris, client_name });
  return Response.json({
    client_id: id, client_name, redirect_uris,
    token_endpoint_auth_method: 'none', grant_types: connectors ? ['authorization_code', 'refresh_token'] : ['authorization_code'],
    response_types: ['code'],
  }, { status: 201, headers });
}

function nextRefreshToken() { return `rsmcp_refresh_${randomBytes(32).toString('base64url')}`; }

function tokenResponse(token: string, scopes: string[], refreshToken?: string, expiresIn?: number) {
  return Response.json({
    access_token: token, token_type: 'Bearer', scope: scopes.join(' '),
    expires_in: expiresIn ?? (refreshToken ? OAUTH_ROTATING_ACCESS_SECONDS : OAUTH_ACCESS_SECONDS),
    ...(refreshToken && { refresh_token: refreshToken }),
  }, { headers });
}

async function exchange(request: Request) {
  const body = await readOAuthBody(request, formType);
  const connectors = connectorOAuthEnabled();
  if (body?.grant_type === 'refresh_token') return connectors ? refresh(body) : oauthError('unsupported_grant_type');
  const input = exchangeSchema.safeParse(body);
  if (!input.success) return oauthError('invalid_request');
  const { client_id, code, redirect_uri, code_verifier } = input.data;
  const client = await resolveOAuthClient(client_id);
  if (!client || !matchesClientRedirect(client.redirect_uris, redirect_uri)) return oauthError('invalid_client');

  const token = newToken();
  const refreshToken = connectors ? nextRefreshToken() : undefined;
  const { data, error } = await adminClient().rpc(connectors ? 'mcp_exchange_connector_code' : 'mcp_exchange_code', {
    p_code_hash: hashToken(code),
    p_client_id: client_id,
    p_redirect_uri: redirect_uri,
    p_challenge: pkceChallenge(code_verifier),
    p_resource: PUBLIC_MCP_ENDPOINT,
    p_token_hash: hashToken(token),
    ...(refreshToken && { p_refresh_hash: hashToken(refreshToken) }),
  });
  if (error) throw error;
  if (!data) return oauthError('invalid_grant');
  if (data.limited) return oauthError('invalid_grant', 400, 'Revoke an existing connection in RoomSketch before connecting again.');
  // The browser can confirm the native client finished without receiving credentials.
  try {
    const completion = await adminClient().from('mcp_oauth_completions')
      .update({ completed_at: new Date().toISOString() }).eq('code_hash', hashToken(code));
    if (completion.error) console.warn('MCP connection completion update failed.');
  } catch { console.warn('MCP connection completion update failed.'); }
  return tokenResponse(token, data.scopes, refreshToken);
}

async function refresh(body: Record<string, string>) {
  const input = refreshSchema.safeParse(body);
  if (!input.success) return oauthError('invalid_request');
  const { client_id, refresh_token } = input.data;
  const { accessToken: token, refreshToken } = refreshCredentials(client_id, refresh_token);
  const { data, error } = await adminClient().rpc('mcp_rotate_oauth_refresh', {
    p_client_id: client_id, p_resource: PUBLIC_MCP_ENDPOINT, p_refresh_hash: hashToken(refresh_token),
    p_new_refresh_hash: hashToken(refreshToken), p_token_hash: hashToken(token),
  });
  if (error) throw error;
  if (!data) return oauthError('invalid_grant');
  return tokenResponse(token, data.scopes, refreshToken, data.expires_in);
}

async function revoke(request: Request) {
  const input = revocationSchema.safeParse(await readOAuthBody(request, formType));
  if (!input.success) return oauthError('invalid_request');
  const { client_id, token } = input.data;
  const db = adminClient();
  if (connectorOAuthEnabled()) {
    const { error } = await db.rpc('mcp_revoke_oauth_credential', {
      p_client_id: client_id, p_resource: PUBLIC_MCP_ENDPOINT, p_hash: hashToken(token),
    });
    if (error) throw error;
    return new Response(null, { status: 200, headers });
  }
  if (!(await resolveOAuthClient(client_id))) return oauthError('invalid_client');
  const { error } = await db.from('mcp_tokens').update({ revoked_at: new Date().toISOString() })
    .eq('oauth_client_id', input.data.client_id).eq('oauth_resource', PUBLIC_MCP_ENDPOINT)
    .eq('token_hash', hashToken(input.data.token)).is('revoked_at', null);
  if (error) throw error;
  return new Response(null, { status: 200, headers });
}

async function consent(request: Request) {
  if (request.headers.get('origin') !== OAUTH_ISSUER) return oauthError('access_denied', 403);
  const form = await readOAuthBody(request, formType);
  if (!form || !['allow', 'deny'].includes(form.decision)) return oauthError('invalid_request');
  const grant = await authorizeRequest(form, resolveOAuthClient);
  if (!grant) return oauthError('invalid_request');
  const { input, scopes, client } = grant;
  const browserCompletion = form.completion === 'true' && request.headers.get('accept') === 'application/json' &&
    new URL(input.redirect_uri).protocol === 'http:';
  const callback = (result: { code: string } | { error: string }) =>
    browserCompletion && 'error' in result ? oauthError(result.error, 403) : new Response(null, { status: 303, headers: {
      Location: oauthRedirect(input, result).href, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    } });
  if (form.decision === 'deny') return callback({ error: 'access_denied' });

  const { data: { user } } = await (await createServerSupabaseClient()).auth.getUser();
  if (!user) return callback({ error: 'login_required' });

  const db = adminClient();
  if (!connectorOAuthEnabled()) {
    const { count, error: countError } = await db.from('mcp_tokens').select('id', { head: true, count: 'exact' })
      .eq('user_id', user.id).is('revoked_at', null).gt('expires_at', new Date().toISOString());
    if (countError) throw countError;
    if ((count ?? 0) >= 20) return callback({ error: 'access_denied' });
  }
  const code = newAuthorizationCode();
  const { error } = await db.from('mcp_oauth_codes').insert({
    code_hash: hashToken(code), user_id: user.id, client_id: input.client_id,
    name: client.client_name ?? 'Assistant browser sign-in', redirect_uri: input.redirect_uri,
    code_challenge: input.code_challenge, resource: PUBLIC_MCP_ENDPOINT, scopes,
  });
  if (error) throw error;
  const cleanup = await db.from('mcp_oauth_codes').delete().lt('expires_at', new Date().toISOString());
  if (cleanup.error) console.warn('MCP authorization code cleanup failed.');
  if (browserCompletion) {
    const id = randomBytes(32).toString('base64url');
    const { error: completionError } = await db.from('mcp_oauth_completions').insert({
      id, code_hash: hashToken(code), user_id: user.id,
    });
    if (completionError) throw completionError;
    const expired = await db.from('mcp_oauth_completions').delete().lt('expires_at', new Date().toISOString());
    if (expired.error) console.warn('MCP connection completion cleanup failed.');
    return Response.json({ callback: oauthRedirect(input, { code }).href, completionId: id }, {
      headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
    });
  }
  return callback({ code });
}
