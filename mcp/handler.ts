import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { allowedOrigin, authenticate } from './auth';
import { createServer } from './server';
import { McpToolError, publicError } from './errors';
import { requestOrigin } from './origin';
import { oauthAvailable, oauthChallenge } from './oauth-metadata';
import { logMcpRequest, mcpRequestId, withMcpRequest, mcpRecord, mcpResultMetadata, noteMcpRpcResult } from './observability';
import { recordMcpMutation } from './mutation-audit';
import { handleEditEvents } from './edit-events';

const MAX_BODY_BYTES = 256 * 1024;

async function boundedBody(request: Request) {
  if (!request.body) throw new McpToolError('invalid_request', 'JSON body required.');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = []; let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) { await reader.cancel(); throw new McpToolError('payload_too_large', 'Maximum MCP body is 256 KiB.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new McpToolError('invalid_request', 'Invalid JSON.'); }
}

export function handleMcp(request: Request) {
  return withMcpRequest(() => respond(request));
}

async function respond(request: Request) {
  const start = performance.now();
  const requestId = mcpRequestId();
  let body: unknown;
  const finish = (response: Response) => {
    response.headers.set('X-Request-Id', requestId);
    logMcpRequest({ request, body, status: response.status, latencyMs: performance.now() - start });
    return response;
  };
  if (process.env.MCP_ENABLED !== 'true') return finish(Response.json({ error: 'RoomSketch MCP is disabled on this deployment. Set MCP_ENABLED=true to enable it.', request_id: requestId }, { status: 503 }));
  if (!allowedOrigin(request)) return finish(Response.json({ error: 'Origin not allowed.', request_id: requestId }, { status: 403 }));
  // Stateless transport: no persistent GET stream or session deletion.
  if (request.method !== 'POST') return finish(new Response(null, { status: 405, headers: { Allow: 'POST' } }));
  try {
    const principal = await authenticate(request);
    body = await boundedBody(request);
    const rpc = mcpRecord(body);
    if (typeof rpc.method === 'string' && rpc.method.startsWith('events/')) {
      const response = await handleEditEvents(rpc.method, rpc.params, rpc.id, principal);
      body = { method: rpc.method };
      response.headers.set('Cache-Control', 'no-store');
      return finish(response);
    }
    const server = createServer(principal, requestOrigin(request));
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    try {
      await server.connect(transport);
      const response = await transport.handleRequest(request, { parsedBody: body });
      // SDK argument validation can return HTTP 200 with isError without invoking a tool handler.
      if (mcpRecord(body).method === 'tools/call' && !mcpResultMetadata().result && !mcpResultMetadata().failed && response.headers.get('content-type')?.includes('application/json')) {
        try { noteMcpRpcResult(await response.clone().json()); } catch { /* Preserve the original transport response. */ }
      }
      response.headers.set('Cache-Control', 'no-store');
      await recordMcpMutation({ principal, request, body, status: response.status, latencyMs: performance.now() - start });
      return finish(response);
    } finally { await server.close(); }
  } catch (error) {
    const code = error instanceof McpToolError ? error.code : 'internal_error';
    const status = code === 'unauthorized' ? 401 : code === 'rate_limited' ? 429 : code === 'payload_too_large' ? 413 :
      code === 'invalid_request' ? 400 : code === 'unavailable' ? 503 : 500;
    const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
    if (status === 401) headers['WWW-Authenticate'] = oauthAvailable(request) ? oauthChallenge() : 'Bearer realm="RoomSketch MCP"';
    if (status === 429) headers['Retry-After'] = '60';
    return finish(Response.json({ error: publicError(error), request_id: requestId }, { status, headers }));
  }
}
