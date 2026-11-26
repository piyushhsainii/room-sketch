jest.mock('../server', () => ({ createServer: jest.fn() }));

import { handleMcp } from '../handler';
import { logMcpRequest, mcpRequestId, noteMcpOutcome, withMcpRequest } from '../observability';

const endpoint = 'https://roomsketch.example/api/mcp';

test('request correlation IDs persist across asynchronous work and differ between requests', async () => {
  const requestIds = await Promise.all(Array.from({ length: 2 }, () => withMcpRequest(async () => {
    const before = mcpRequestId();
    await Promise.resolve();
    expect(mcpRequestId()).toBe(before);
    return before;
  })));
  expect(new Set(requestIds).size).toBe(2);
});

test('logs classify latency and errors using fixed labels and exclude credentials and arguments', () => {
  const log = jest.spyOn(console, 'info').mockImplementation(() => {});
  process.env.MCP_OBSERVABILITY = 'true';
  try {
    withMcpRequest(() => {
      const requestId = mcpRequestId();
      const request = new Request(endpoint, { method: 'POST', headers: {
        Authorization: 'Bearer sensitive-fixture', 'User-Agent': 'Codex/1 (sensitive-fixture)',
      } });
      noteMcpOutcome('sensitive-fixture');
      logMcpRequest({ request, status: 200, latencyMs: 25.3, body: {
        method: 'tools/call', params: { name: 'get_project', arguments: { project_id: 'sensitive-fixture' } },
      } });
      const logged = log.mock.calls[0][0];
      expect(JSON.parse(logged)).toEqual({ event: 'mcp_request', request_id: requestId, method: 'POST',
        rpc_method: 'tools/call', tool: 'get_project', client: 'codex', status: 200, outcome: 'error', latency_ms: 25 });
      expect(logged).not.toContain('sensitive-fixture');
    });
  } finally {
    delete process.env.MCP_OBSERVABILITY;
    log.mockRestore();
  }
});

test('transport correlates even disabled responses in headers and JSON', async () => {
  process.env.MCP_ENABLED = 'false';
  try {
    const response = await handleMcp(new Request(endpoint, { method: 'POST' }));
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.request_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.headers.get('X-Request-Id')).toBe(body.request_id);
  } finally { delete process.env.MCP_ENABLED; }
});
