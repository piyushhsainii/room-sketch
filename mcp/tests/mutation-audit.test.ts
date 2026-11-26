jest.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: jest.fn() }));
jest.mock('../auth', () => ({ adminClient: jest.fn() }));

import { GET } from '@/app/api/admin/mcp-summary/route';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { adminClient } from '../auth';
import { mutationAuditEvent } from '../mutation-audit';
import { mcpRequestId, noteMcpResult, withMcpRequest } from '../observability';

const projectId = '00000000-0000-4000-8000-000000000001';
const revision = '00000000-0000-4000-8000-000000000002';
const actor = '00000000-0000-4000-8000-000000000003';
const operation = '00000000-0000-4000-8000-000000000004';

test('audits validated mutation metadata without recording tool arguments or credentials', () => {
  withMcpRequest(() => {
    noteMcpResult({ project_id: projectId, revision, payload: 'private fixture' });
    const event = mutationAuditEvent({
      principal: { userId: actor, tokenId: 'private fixture', scopes: ['projects:write'], projectIds: null },
      request: new Request('https://roomsketch.example/api/mcp', { headers: { 'User-Agent': 'Codex' } }),
      body: { method: 'tools/call', params: { name: 'apply_changes', arguments: { request_id: operation, operations: ['private fixture'] } } },
      status: 200, latencyMs: 15.3,
    });
    expect(event).toEqual({ p_request_id: mcpRequestId(), p_actor_id: actor, p_client: 'codex', p_tool: 'apply_changes',
      p_project_id: projectId, p_revision: revision, p_operation_request_id: operation, p_outcome: 'succeeded', p_latency_ms: 15 });
    expect(JSON.stringify(event)).not.toContain('private fixture');
  });
});

test('read tools and default intent dry runs generate no audit event', () => {
  const base = { principal: { userId: actor, tokenId: 'token', scopes: ['projects:write'], projectIds: null },
    request: new Request('https://roomsketch.example/api/mcp'), status: 200, latencyMs: 1 };
  for (const name of ['get_project', 'furnish_room', 'set_lighting_mood']) {
    expect(mutationAuditEvent({ ...base, body: { method: 'tools/call', params: { name } } })).toBeNull();
  }
});

test('admin summary requires an allowed cookie-backed identity and bounds the requested range', async () => {
  process.env.MCP_MUTATION_AUDIT = 'true';
  process.env.ADMIN_EMAILS = 'owner@example.org';
  const client = (email: string) => ({ auth: { getUser: async () => ({ data: { user: { email } } }) } });
  const rpc = jest.fn(async () => ({ data: [{ tool: 'apply_changes', calls: 2, errors: 1, p95_ms: 420 }], error: null }));
  jest.mocked(adminClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof adminClient>);
  const get = (query = '') => GET(new Request(`https://roomsketch.example/api/admin/mcp-summary${query}`));
  try {
    jest.mocked(createServerSupabaseClient).mockResolvedValue(client('guest@example.org') as never);
    expect((await get()).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
    jest.mocked(createServerSupabaseClient).mockResolvedValue(client('owner@example.org') as never);
    expect((await get('?days=180')).status).toBe(400);
    const response = await get('?days=3');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toMatchObject({ days: 3, tools: [{ tool: 'apply_changes', errors: 1 }] });
    expect(rpc).toHaveBeenCalledWith('mcp_mutation_summary', { p_days: 3 });
  } finally {
    delete process.env.ADMIN_EMAILS;
    delete process.env.MCP_MUTATION_AUDIT;
  }
});
