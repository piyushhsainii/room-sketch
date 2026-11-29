jest.mock('../auth', () => ({ ...jest.requireActual('../auth'), adminClient: jest.fn() }));

import { adminClient } from '../auth';
import { ProjectService } from '../service';
import { emptyDocument } from '../document';

const previous = process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED;
afterEach(() => {
  if (previous === undefined) delete process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED;
  else process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED = previous;
  jest.clearAllMocks();
});
const principal = { tokenId: 'token', userId: 'owner', scopes: ['projects:read', 'projects:write'], projectIds: null };
const write = { requestId: 'request', hash: 'hash', projectId: 'new-project', name: 'House', create: true,
  baseRevision: null, document: emptyDocument() };

test('free-mode MCP writes pass unlimited through to SQL without reading billing', async () => {
  process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED = 'false';
  const db = { from: jest.fn(() => { throw Error('Billing must not be queried'); }), rpc: jest.fn(async () => ({ data: { project_id: write.projectId }, error: null })) };
  jest.mocked(adminClient).mockReturnValue(db as never);
  const service = new ProjectService(principal);
  await expect(service.plan()).resolves.toMatchObject({ label: 'Free access', projectLimit: Infinity });
  await service.write(write);
  expect(db.rpc).toHaveBeenCalledWith('mcp_write_project', expect.objectContaining({ p_project_limit: null, p_token_id: 'token', p_create: true }));
  expect(db.from).not.toHaveBeenCalled();
});

test('the enabled payment gate retains the subscribed project limit', async () => {
  process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED = 'true';
  const query = { select: jest.fn(), eq: jest.fn(), maybeSingle: jest.fn(async () => ({ data: { plan_id: 'pro', status: 'active' }, error: null })) };
  query.select.mockReturnValue(query); query.eq.mockReturnValue(query);
  const db = { from: jest.fn(() => query), rpc: jest.fn(async () => ({ data: {}, error: null })) };
  jest.mocked(adminClient).mockReturnValue(db as never);
  await new ProjectService(principal).write(write);
  expect(db.rpc).toHaveBeenCalledWith('mcp_write_project', expect.objectContaining({ p_project_limit: 5 }));
});

test('free access preserves MCP scope and project restrictions', async () => {
  process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED = 'false';
  const db = { rpc: jest.fn() };
  jest.mocked(adminClient).mockReturnValue(db as never);
  await expect(new ProjectService({ ...principal, scopes: ['projects:read'] }).write(write)).rejects.toMatchObject({ code: 'insufficient_scope' });
  await expect(new ProjectService({ ...principal, projectIds: ['existing'] }).write(write)).rejects.toMatchObject({ code: 'insufficient_scope' });
  expect(db.rpc).not.toHaveBeenCalled();
});
