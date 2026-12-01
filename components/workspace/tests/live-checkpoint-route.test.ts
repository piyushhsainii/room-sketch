jest.mock('server-only', () => ({}), { virtual: true });
jest.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: jest.fn() }));
jest.mock('@/mcp/auth', () => ({ adminClient: jest.fn() }));
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { GET } from '@/app/api/live-agent/checkpoints/[runId]/route';
import { createCheckpointBatchHook } from '@/lib/live-agent/checkpoints.server';
import { checkpointFixture, FIXTURE_RUN_ID } from '@/lib/live-agent/checkpoint-fixtures';

const context = { params: Promise.resolve({ runId: FIXTURE_RUN_ID }) };
const request = () => new Request(`https://roomsketch.test/api/live-agent/checkpoints/${FIXTURE_RUN_ID}?after=0`);
beforeEach(() => { jest.clearAllMocks(); process.env.LIVE_AGENT_CHECKPOINTS = 'true'; });
afterEach(() => { delete process.env.LIVE_AGENT_CHECKPOINTS; });

test('disabled flag performs no authentication or checkpoint reads', async () => {
  process.env.LIVE_AGENT_CHECKPOINTS = 'false';
  expect((await GET(request(), context)).status).toBe(404);
  expect(createServerSupabaseClient).not.toHaveBeenCalled();
});

test('anonymous reads are rejected and private responses cannot be cached', async () => {
  (createServerSupabaseClient as jest.Mock).mockResolvedValue({ auth: { getUser: async () => ({ data: { user: null } }) } });
  const response = await GET(request(), context);
  expect(response.status).toBe(401); expect(response.headers.get('cache-control')).toBe('private, no-store');
});

test('cross-account/expired runs are unavailable before reading geometry', async () => {
  const query: Record<string, jest.Mock> = {};
  for (const name of ['select', 'eq', 'gt']) query[name] = jest.fn(() => query);
  query.maybeSingle = jest.fn(async () => ({ data: null, error: null }));
  const from = jest.fn(() => query);
  (createServerSupabaseClient as jest.Mock).mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) }, from });
  expect((await GET(request(), context)).status).toBe(404);
  expect(query.eq).toHaveBeenCalledWith('owner_id', 'owner');
  expect(from).toHaveBeenCalledTimes(1);
});

test('owner receives latest snapshot, while an up-to-date cursor avoids downloading geometry', async () => {
  const checkpoint = checkpointFixture(3);
  const row = { run_id: checkpoint.runId, version: checkpoint.version, sequence: checkpoint.sequence,
    document: checkpoint.document, affected_entity_ids: checkpoint.affectedEntityIds, created_at: checkpoint.createdAt };
  const makeQuery = (data: unknown) => {
    const query: Record<string, jest.Mock> = {};
    for (const name of ['select', 'eq', 'gt', 'order', 'limit']) query[name] = jest.fn(() => query);
    query.maybeSingle = jest.fn(async () => ({ data, error: null }));
    return query;
  };
  const from = jest.fn((table: string) => makeQuery(table === 'agent_runs' ? { id: FIXTURE_RUN_ID, checkpoint_version: 3 } : row));
  (createServerSupabaseClient as jest.Mock).mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) }, from });
  const response = await GET(request(), context);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ version: 3, checkpoint });
  from.mockClear();
  const unchanged = await GET(new Request(`https://roomsketch.test/api/live-agent/checkpoints/${FIXTURE_RUN_ID}?after=3`), context);
  expect(await unchanged.json()).toEqual({ version: 3, checkpoint: null });
  expect(from).toHaveBeenCalledTimes(1);
});

test('auth outages cannot authorize reads using a stale user', async () => {
  const from = jest.fn();
  (createServerSupabaseClient as jest.Mock).mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: 'stale' } }, error: new Error('offline') }) }, from });
  expect((await GET(request(), context)).status).toBe(503);
  expect(from).not.toHaveBeenCalled();
});

test('overlapping batches coalesce to newest and snapshot input before later edits', async () => {
  let release!: () => void;
  const written: number[] = [];
  const write = jest.fn(async (batch) => {
    written.push(batch.batchIndex);
    if (batch.batchIndex === 1) await new Promise<void>(resolve => { release = resolve; });
  });
  const hook = createCheckpointBatchHook(write);
  const source = checkpointFixture().document;
  const batch = (index: number) => ({ runId: FIXTURE_RUN_ID, ownerId: 'owner', batchIndex: index, document: source });
  const first = hook(batch(1)); await Promise.resolve();
  const second = hook(batch(2)); const third = hook(batch(3));
  source.projectFloorPlan.floors[0].state.rooms[0].width = 100;
  release(); await Promise.all([first, second, third]);
  expect(written).toEqual([1, 3]);
  expect(write.mock.calls[1][0].document.projectFloorPlan.floors[0].state.rooms[0].width).toBe(6);
});

test('a failed write cannot discard an already queued newer batch', async () => {
  let fail!: (error: Error) => void;
  const write = jest.fn().mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; })).mockResolvedValue(undefined);
  const hook = createCheckpointBatchHook(write);
  const first = hook({ runId: FIXTURE_RUN_ID, ownerId: 'owner', batchIndex: 1, document: checkpointFixture().document });
  await Promise.resolve();
  const next = hook({ runId: FIXTURE_RUN_ID, ownerId: 'owner', batchIndex: 2, document: checkpointFixture(2).document });
  fail(new Error('transient failure'));
  await expect(first).rejects.toThrow('transient failure');
  await expect(next).rejects.toThrow('transient failure');
  expect(write).toHaveBeenCalledTimes(2);
  expect(write.mock.calls[1][0].batchIndex).toBe(2);
});
