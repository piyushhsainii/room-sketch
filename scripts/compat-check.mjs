import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const accept = 'application/json, text/event-stream';
const fixtures = {
  Claude: 'https://claude.ai/api/mcp/auth_callback',
  ChatGPT: 'https://chatgpt.com/connector_platform_oauth_redirect',
  Codex: 'http://127.0.0.1:45123/callback',
};

function ensure(condition, detail) {
  if (!condition) throw new Error(detail);
}

function toolData(result) {
  if (result.structuredContent) return result.structuredContent.data ?? result.structuredContent.result ?? result.structuredContent;
  return JSON.parse(result.content.find(item => item.type === 'text')?.text ?? 'null');
}

export async function checkCompatibility({ url, token, oauthToken, projectId, registerFixtures, fetcher = fetch }) {
  const endpoint = new URL(url);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
  ensure((endpoint.protocol === 'https:' || (endpoint.protocol === 'http:' && loopback)) && !endpoint.username &&
    !endpoint.password && !endpoint.search && !endpoint.hash, 'Use a public HTTPS or loopback HTTP endpoint without URL credentials.');
  const request = (input, init) => fetcher(input, { ...init, redirect: 'manual', signal: init?.signal ?? AbortSignal.timeout(10_000) });
  const results = [];
  async function check(name, action, skip) {
    if (skip) return results.push({ name, status: 'SKIP', detail: skip });
    try { results.push({ name, status: 'PASS', detail: await action() }); }
    catch { results.push({ name, status: 'FAIL', detail: 'Response did not meet the expected contract.' }); }
  }

  let discovery;
  let metadata;
  await check('Unauthorized request', async () => {
    const response = await request(endpoint, { method: 'POST', headers: { Accept: accept, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) });
    ensure(response.status === 401);
    const challenge = response.headers.get('www-authenticate') ?? '';
    const resource = /resource_metadata="([^"]+)"/.exec(challenge)?.[1];
    ensure(resource && new URL(resource).origin === endpoint.origin);
    discovery = resource;
    return '401 Bearer challenge points to same-origin resource metadata.';
  });
  await check('OAuth discovery', async () => {
    ensure(discovery);
    const response = await request(discovery);
    const resource = await response.json();
    ensure(response.ok && resource.resource === endpoint.href && resource.authorization_servers?.includes(endpoint.origin));
    const issuerResponse = await request(new URL('/.well-known/oauth-authorization-server', endpoint));
    const issuer = await issuerResponse.json();
    ensure(issuerResponse.ok && issuer.issuer === endpoint.origin && issuer.code_challenge_methods_supported?.includes('S256') &&
      issuer.grant_types_supported?.includes('refresh_token') && issuer.authorization_response_iss_parameter_supported === true);
    for (const entry of ['authorization_endpoint', 'token_endpoint', 'registration_endpoint']) ensure(new URL(issuer[entry]).origin === endpoint.origin);
    metadata = issuer;
    return 'Resource audience, issuer, PKCE S256, and refresh are advertised.';
  });
  await check('Stateless GET', async () => {
    const response = await request(endpoint, { headers: { Accept: 'text/event-stream' } });
    ensure(response.status === 405 && response.headers.get('allow')?.split(/\s*,\s*/).includes('POST'));
    return 'GET returns 405 and advertises POST.';
  });

  for (const [name, callback] of Object.entries(fixtures)) {
    await check(`${name} dynamic registration`, async () => {
      ensure(metadata);
      const response = await request(metadata.registration_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_name: `${name} compatibility check`, redirect_uris: [callback], token_endpoint_auth_method: 'none' }) });
      const registration = await response.json();
      ensure(response.status === 201 && Boolean(registration.client_id) && registration.redirect_uris?.includes(callback));
      return 'Registered the expected callback.';
    }, registerFixtures ? undefined : 'Use --register-fixtures to create test client registrations.');
  }

  for (const [label, credential] of [['Manual bearer', token], ['OAuth bearer', oauthToken]]) {
    const client = new Client({ name: 'roomsketch-compat-check', version: '1.0.0' });
    try {
      await check(`${label} and tools/list`, async () => {
        await client.connect(new StreamableHTTPClientTransport(endpoint, { fetch: request,
          requestInit: { headers: { Authorization: `Bearer ${credential}` } } }));
        const { tools } = await client.listTools();
        ensure(['get_capabilities', 'get_project', 'preview_changes'].every(name => tools.some(tool => tool.name === name)));
        return 'Official SDK initialized and discovered core tools.';
      }, credential ? undefined : 'No credential supplied.');
      if (!credential) continue;
      await check(`${label} read-only tool`, async () => {
        const result = await client.callTool({ name: 'get_capabilities', arguments: {} });
        ensure(!result.isError && toolData(result));
        return 'get_capabilities returned data.';
      });
      await check(`${label} argument validation`, async () => {
        try {
          const failure = await client.callTool({ name: 'get_project', arguments: { project_id: 'invalid' } });
          ensure(failure.isError);
        } catch (error) {
          ensure(error?.code === -32602);
        }
        return 'A malformed project ID was rejected.';
      });
      await check(`${label} project preview`, async () => {
        const read = () => client.callTool({ name: 'get_project', arguments: { project_id: projectId } });
        const before = await read();
        const revision = toolData(before)?.revision;
        ensure(!before.isError && revision);
        const preview = await client.callTool({ name: 'preview_changes', arguments: { project_id: projectId,
          operations: [{ op: 'add_floor', ref: 'compat-preview', label: 'Compatibility dry run', height: 3 }] } });
        ensure(!preview.isError && toolData(preview)?.base_revision === revision);
        ensure(toolData(await read())?.revision === revision);
        return 'Preview returned the saved base revision and left it unchanged.';
      }, projectId ? undefined : 'Supply --project-id for a test project with room for another floor.');
    } finally { await client.close(); }
  }

  for (const name of ['Claude.ai', 'ChatGPT developer connection', 'Codex loopback', 'MCP Inspector']) {
    results.push({ name: `${name} end-to-end`, status: 'MANUAL', detail: 'Complete the client-specific check in docs/CONNECTING.md.' });
  }
  return results;
}

export function markdownReport(results) {
  return '# RoomSketch MCP compatibility\n\n| Check | Status | Result |\n| --- | --- | --- |\n' +
    results.map(({ name, status, detail }) => `| ${name} | ${status} | ${detail} |`).join('\n') + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: {
    url: { type: 'string' }, 'project-id': { type: 'string' }, 'register-fixtures': { type: 'boolean' }, report: { type: 'string' },
  } });
  try {
    const results = await checkCompatibility({ url: values.url ?? process.env.ROOMSKETCH_MCP_URL ?? 'http://localhost:3000/api/mcp',
      token: process.env.ROOMSKETCH_MCP_TOKEN, oauthToken: process.env.ROOMSKETCH_MCP_OAUTH_ACCESS_TOKEN,
      projectId: values['project-id'], registerFixtures: values['register-fixtures'],
    });
    const rendered = markdownReport(results);
    if (values.report) await writeFile(values.report, rendered);
    process.stdout.write(rendered);
    if (results.some(result => result.status === 'FAIL')) process.exitCode = 1;
  } catch {
    process.stderr.write('Compatibility check could not run. Verify the endpoint and output path.\n');
    process.exitCode = 1;
  }
}
