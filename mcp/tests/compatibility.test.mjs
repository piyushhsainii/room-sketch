import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { checkCompatibility, markdownReport } from '../../scripts/compat-check.mjs';

const projectId = '00000000-0000-4000-8000-000000000001';
const revision = '00000000-0000-4000-8000-000000000002';

async function roomSketchFixture(request) {
  const { origin, pathname } = new URL(request.url);
  const resource = `${origin}/api/mcp`;
  const discovery = `${origin}/.well-known/oauth-protected-resource`;
  if (pathname === '/.well-known/oauth-protected-resource') return Response.json({ resource, authorization_servers: [origin] });
  if (pathname === '/.well-known/oauth-authorization-server') return Response.json({
    issuer: origin, authorization_endpoint: origin + '/api/oauth/authorize', token_endpoint: origin + '/api/oauth/token',
    registration_endpoint: origin + '/api/oauth/register', code_challenge_methods_supported: ['S256'],
    grant_types_supported: ['authorization_code', 'refresh_token'], authorization_response_iss_parameter_supported: true,
  });
  if (pathname === '/api/oauth/register') return Response.json({ ...(await request.json()), client_id: 'fake-public-client' }, { status: 201 });
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (!['Bearer manual-fixture', 'Bearer oauth-fixture'].includes(request.headers.get('authorization'))) {
    return new Response(null, { status: 401, headers: { 'WWW-Authenticate': `Bearer resource_metadata="${discovery}"` } });
  }
  const server = new McpServer({ name: 'roomsketch-fixture', version: '1.0.0' });
  const data = result => ({ structuredContent: { result }, content: [{ type: 'text', text: JSON.stringify(result) }] });
  server.registerTool('get_capabilities', {}, async () => data({ units: 'metres' }));
  server.registerTool('get_project', { inputSchema: { project_id: z.string().uuid() } }, async () => data({ revision }));
  server.registerTool('preview_changes', { inputSchema: { project_id: z.string().uuid(), operations: z.array(z.object({ op: z.string() })) } },
    async () => data({ base_revision: revision }));
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  await server.connect(transport);
  try { return await transport.handleRequest(request); }
  finally { await server.close(); }
}

async function verifyMatrix(url, fetcher) {
  const results = await checkCompatibility({ url, fetcher,
    token: 'manual-fixture', oauthToken: 'oauth-fixture', projectId, registerFixtures: true });
  assert.deepEqual(results.filter(result => result.status === 'FAIL'), []);
  assert.equal(results.filter(result => result.status === 'PASS').length, 14);
  assert.equal(results.filter(result => result.status === 'MANUAL').length, 4);
  assert.doesNotMatch(markdownReport(results), /manual-fixture|oauth-fixture|fake-public-client/);
}

test('compatibility script produces a sanitized dry-run matrix', async () => {
  await verifyMatrix('http://127.0.0.1:32042/api/mcp', (url, init) => roomSketchFixture(new Request(url, init)));
});

test('compatibility script works over real loopback HTTP', { skip: process.env.ROOMSKETCH_TEST_LOOPBACK !== 'true' }, async () => {
  const listener = createServer(async (incoming, outgoing) => {
    try {
      const chunks = [];
      for await (const chunk of incoming) chunks.push(chunk);
      const response = await roomSketchFixture(new Request(`http://${incoming.headers.host}${incoming.url}`, {
        method: incoming.method, headers: incoming.headers, ...(chunks.length && { body: Buffer.concat(chunks) }),
      }));
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch { outgoing.writeHead(500).end(); }
  });
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  try {
    await verifyMatrix(`http://127.0.0.1:${listener.address().port}/api/mcp`);
  } finally { await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve())); }
});
