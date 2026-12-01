import { spawn } from 'node:child_process';
import { request as httpRequest } from 'node:http';
import { createServer } from 'node:net';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import JSZip from 'jszip';

// Smoke-test built Next.js boundaries without credentials or database writes.
const socket = createServer(); socket.listen(0, '127.0.0.1'); await once(socket, 'listening');
const port = socket.address().port; await new Promise(resolve => socket.close(resolve));
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port), '-H', '127.0.0.1'], {
  cwd: process.cwd(), env: { ...process.env, MCP_ENABLED: 'true', MCP_CONNECTOR_OAUTH: 'false',
    MCP_OAUTH_SIGNING_KEY: 'build-smoke-test-key', NEXT_TELEMETRY_DISABLED: '1' }, windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { output = (output + data.toString()).slice(-12000); });
const origin = `http://127.0.0.1:${port}`;
const endpoint = new URL(process.env.NEXT_PUBLIC_MCP_URL || 'https://roomsketch.vercel.app/api/mcp');
function requestAsDeployment(path, body) {
  return new Promise((resolve, reject) => {
    const request = httpRequest(origin + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Host: endpoint.host, 'X-Forwarded-Proto': endpoint.protocol.slice(0, -1),
        ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}),
      },
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString() }));
      response.on('error', reject);
    });
    request.setTimeout(5000, () => request.destroy(new Error(`Timed out requesting ${path}`)));
    request.on('error', reject);
    request.end(body);
  });
}
try {
  let ready = false;
  let lastResult = '';
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`Next.js exited: ${output}`);
    try { const response = await fetch(`${origin}/api/mcp`, { signal: AbortSignal.timeout(1000) }); ready = response.status === 405; lastResult = `HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`; }
    catch (error) { lastResult = error.message; }
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  assert.ok(ready, `Built endpoint did not start (${lastResult}): ${output}`);
  const missing = await fetch(`${origin}/api/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(missing.status, 401); assert.match(missing.headers.get('www-authenticate'), /Bearer/);
  const foreign = await fetch(`${origin}/api/mcp`, { method: 'POST', headers: { Origin: 'https://untrusted.example' }, body: '{}' });
  assert.equal(foreign.status, 403);
  const csrf = await fetch(`${origin}/api/mcp/tokens`, { method: 'POST', headers: { Origin: 'https://untrusted.example' }, body: '{}' });
  assert.equal(csrf.status, 403);
  const page = await fetch(`${origin}/mcp`);
  assert.equal(page.status, 200); assert.match(await page.text(), /Sign in to manage access/);
  const docs = await fetch(`${origin}/docs/mcp`);
  assert.equal(docs.status, 200);
  const docsHtml = await docs.text();
  for (const section of ['cli', 'tokens', 'plugins', 'use-cases', 'tools', 'troubleshooting']) assert.ok(docsHtml.includes(`id="${section}"`));
  const discoveryPath = '/.well-known/oauth-protected-resource' + endpoint.pathname;
  const oauthChallenge = await requestAsDeployment(endpoint.pathname, '{}');
  assert.equal(oauthChallenge.status, 401);
  assert.match(oauthChallenge.headers['www-authenticate'], /resource_metadata=/);
  const discovery = await requestAsDeployment(discoveryPath);
  assert.equal(discovery.status, 200);
  assert.equal(JSON.parse(discovery.body).resource, endpoint.href);
  const metadata = await requestAsDeployment('/.well-known/oauth-authorization-server');
  assert.equal(metadata.status, 200);
  const { registration_endpoint, authorization_endpoint } = JSON.parse(metadata.body);
  const callback = 'http://127.0.0.1:32142/callback';
  const registered = await requestAsDeployment(new URL(registration_endpoint).pathname, JSON.stringify({ redirect_uris: [callback] }));
  assert.equal(registered.status, 201);
  const grant = new URLSearchParams({
    client_id: JSON.parse(registered.body).client_id, redirect_uri: callback, response_type: 'code',
    code_challenge: 'a'.repeat(43), code_challenge_method: 'S256', state: 'build-test',
  });
  const signIn = await requestAsDeployment(new URL(authorization_endpoint).pathname + '?' + grant);
  // Next can send a meta refresh when the browser page is already streaming.
  const target = [302, 303, 307, 308].includes(signIn.status) ? signIn.headers.location :
    signIn.body.match(/<meta\b[^>]*http-equiv="refresh"[^>]*content="\d+;url=([^"]+)"/i)?.[1];
  assert.ok(target, `Missing login redirect (HTTP ${signIn.status})`);
  let location = new URL(target, endpoint.origin);
  assert.equal(location.origin, endpoint.origin, 'Login redirect must remain on the application origin');
  // The OAuth API may first hand off to the cookie-backed consent page.
  if (location.pathname === '/mcp/authorize') {
    assert.equal(location.searchParams.get('state'), 'build-test');
    const consent = await requestAsDeployment(location.pathname + location.search);
    const next = [302, 303, 307, 308].includes(consent.status) ? consent.headers.location :
      consent.body.match(/<meta\b[^>]*http-equiv="refresh"[^>]*content="\d+;url=([^"]+)"/i)?.[1];
    assert.ok(next, `Missing consent-page login redirect (HTTP ${consent.status})`);
    location = new URL(next, endpoint.origin);
    assert.equal(location.origin, endpoint.origin, 'Consent login must remain on the application origin');
  }
  assert.equal(location.pathname, '/login');
  assert.ok(location.searchParams.get('redirectTo').startsWith('/mcp/authorize?'));
  const download = await fetch(`${origin}/api/mcp/plugin-template`);
  assert.equal(download.status, 200);
  const zip = await JSZip.loadAsync(await download.arrayBuffer());
  const config = JSON.parse(await zip.file('roomsketch-plugin/.mcp.json').async('string'));
  assert.equal(config.mcpServers.roomsketch.url, process.env.NEXT_PUBLIC_MCP_URL || 'https://roomsketch.vercel.app/api/mcp');
  assert.equal(config.mcpServers.roomsketch.headers.Authorization, 'Bearer ${ROOMSKETCH_MCP_TOKEN}');
  console.log('Built routes passed: OAuth discovery and sign-in handoff, MCP origin checks, Connections, documentation, and plugin ZIP. No database writes used.');
} finally { child.kill(); }
