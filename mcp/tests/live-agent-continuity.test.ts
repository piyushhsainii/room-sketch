import { createRunLinker, liveAgentContinuityEnabled, type ContinuityRun, type ContinuityStore, type LinkContext, type LinkedEvent } from '../live-agent-linking';
import { publicSummary, runMetadataSchema, sanitizeObservedSummary, trustedClaudeConversationUrl } from '../../lib/live-agent/continuity-validation';
import { presentTimeline, type TimelineEntry } from '../../lib/live-agent/timeline-presentation';
import { signPreview, verifyPreview } from '../preview-receipt';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { RunTimelinePanel } from '../../components/live-agent/RunTimelinePanel';

const runId = '12345678-1234-4123-8123-123456789abc';
const rev4 = '00000000-0000-4000-8000-000000000004';
const rev5 = '00000000-0000-4000-8000-000000000005';
const metadata = { run_ref: runId, decision_summary: 'Keep the entrance clear for access.' };
const principal = { userId: 'owner', tokenId: 'token', scopes: ['projects:read', 'projects:write'], projectIds: null };
const context = (patch: Partial<LinkContext> = {}): LinkContext => ({ principal, projectId: 'project',
  baseRevision: rev4, currentRevision: rev4, requestId: 'request-a', stage: 'preview', fingerprint: 'hash-a',
  scope: 'projects:read', observed: { effects: ['Preview prepared'], safe_arguments: { batch_count: 2 } }, ...patch });

/** Fixture deliberately implements the production adapter's serialized transaction contract. */
function fixture(patch: Partial<ContinuityRun> = {}) {
  const run: ContinuityRun = { id: runId, ownerId: 'owner', projectId: 'project', baseRevision: rev4,
    status: 'active', expiresAt: 10_000, ...patch };
  const events: LinkedEvent[] = [];
  let tail = Promise.resolve();
  const store: ContinuityStore = {
    transaction: async (id, owner, work) => {
      const previous = tail;
      let release!: () => void;
      tail = new Promise<void>(resolve => { release = resolve; });
      await previous;
      try {
        return await work({ run: id === run.id && owner === run.ownerId ? run : null,
          receipt: async (requestId, stage) => events.find(e => e.requestId === requestId && e.stage === stage) ?? null,
          append: async event => {
            events.push(event);
            if (event.stage === 'save') run.status = 'saved';
            if (event.signal) run.status = event.signal;
            return event;
          } });
      } finally { release(); }
    },
  };
  return { run, events, store, linker: createRunLinker(store, true, () => 1000) };
}

describe('optional cross-call continuity', () => {
  test('requires independent Phase 1 and Phase 3 server flags', () => {
    const sync = process.env.LIVE_AGENT_SYNC; const continuity = process.env.LIVE_AGENT_CONTINUITY;
    try {
      process.env.LIVE_AGENT_SYNC = 'true'; delete process.env.LIVE_AGENT_CONTINUITY;
      expect(liveAgentContinuityEnabled()).toBe(false);
      process.env.LIVE_AGENT_CONTINUITY = 'true';
      expect(liveAgentContinuityEnabled()).toBe(true);
      process.env.LIVE_AGENT_SYNC = 'false';
      expect(liveAgentContinuityEnabled()).toBe(false);
    } finally {
      if (sync === undefined) delete process.env.LIVE_AGENT_SYNC; else process.env.LIVE_AGENT_SYNC = sync;
      if (continuity === undefined) delete process.env.LIVE_AGENT_CONTINUITY; else process.env.LIVE_AGENT_CONTINUITY = continuity;
    }
  });
  test('legacy calls and disabled flag do not touch storage or parse metadata', async () => {
    const store = { transaction: jest.fn() };
    expect(await createRunLinker(store, true).admit(undefined, context())).toBeUndefined();
    expect(await createRunLinker(store, false).record({ nonsense: true }, context())).toBeUndefined();
    expect(store.transaction).not.toHaveBeenCalled();
  });

  test('one explicit run spans preview, revision, validation, and committed save', async () => {
    const { linker, events, run } = fixture();
    for (const stage of ['preview', 'revision', 'validation', 'save'] as const) {
      const call = context({ stage, scope: stage === 'save' ? 'projects:write' : 'projects:read',
        ...(stage === 'save' && { committedRevision: rev5 }) });
      expect(await linker.admit(metadata, call)).toBe(runId);
      await linker.record(metadata, call);
    }
    expect(events.map(e => e.runId)).toEqual([runId, runId, runId, runId]);
    expect(events.at(-1)?.committedRevision).toBe(rev5);
    expect(run.status).toBe('saved');
  });

  test('concurrent identical receipts deduplicate and reconnect replay works after save', async () => {
    const { linker, events } = fixture();
    const call = context({ stage: 'save', scope: 'projects:write', committedRevision: rev5 });
    await Promise.all([linker.record(metadata, call), linker.record(metadata, call)]);
    expect(events).toHaveLength(1);
    expect(await linker.admit(metadata, { ...call, currentRevision: rev5 })).toBe(runId);
    expect(await linker.record(metadata, { ...call, currentRevision: rev5 })).toEqual(events[0]);
  });

  test('same request ID with changed build is rejected rather than silently linked', async () => {
    const { linker } = fixture();
    await linker.record(metadata, context());
    await expect(linker.admit(metadata, context({ fingerprint: 'changed' }))).rejects.toMatchObject({ code: 'idempotency_conflict' });
  });

  test.each([
    { principal: { ...principal, userId: 'other' } },
    { principal: { ...principal, projectIds: ['other-project'] } },
    { projectId: 'other-project' },
  ])('denies foreign owners, narrowed credentials, and target changes: %p', async patch => {
    const { linker, events } = fixture();
    await expect(linker.admit(metadata, context(patch))).rejects.toMatchObject({ code: 'not_found' });
    expect(events).toHaveLength(0);
  });

  test('rechecks authorization even for an existing receipt', async () => {
    const { linker } = fixture();
    await linker.record(metadata, context());
    await expect(linker.admit(metadata, context({ principal: { ...principal, scopes: [] } })))
      .rejects.toMatchObject({ code: 'insufficient_scope' });
  });

  test('new build can exist without a project; restricted project credentials cannot link it', async () => {
    const { linker } = fixture({ projectId: null, baseRevision: null });
    const call = context({ projectId: null, baseRevision: null, currentRevision: null });
    expect(await linker.admit(metadata, call)).toBe(runId);
    await expect(linker.admit(metadata, { ...call, principal: { ...principal, projectIds: ['project'] } }))
      .rejects.toMatchObject({ code: 'not_found' });
  });

  test.each(['bad', '12345678-1234-4123-8123-123456789abd', ''])('fails closed for malformed or unknown references %s', async id => {
    const { linker } = fixture();
    await expect(linker.admit({ run_ref: id }, context())).rejects.toBeDefined();
  });

  test.each([{ baseRevision: '00000000-0000-4000-8000-000000000003' }, { currentRevision: rev5 }])('rejects stale bases %p', async patch => {
    const { linker } = fixture();
    await expect(linker.admit(metadata, context(patch))).rejects.toMatchObject({ code: 'revision_conflict' });
  });

  test('competing attempts do not merge based on project or time', async () => {
    const a = fixture(); const b = fixture();
    await a.linker.record(metadata, context());
    expect(b.events).toHaveLength(0);
    await expect(a.linker.admit({ run_ref: '12345678-1234-4123-8123-123456789abd' }, context()))
      .rejects.toMatchObject({ code: 'not_found' });
  });

  test.each(['cancelled', 'abandoned'] as const)('%s signals terminate an attempt and replay safely', async signal => {
    const { linker, run, events } = fixture();
    const call = context({ stage: 'signal' }); const input = { ...metadata, signal };
    await linker.record(input, call);
    expect(run.status).toBe(signal);
    await linker.record(input, call);
    expect(events).toHaveLength(1);
    await expect(linker.admit(metadata, context({ requestId: 'new' }))).rejects.toMatchObject({ code: 'stale_run' });
  });

  test('expired runs reject new activity and save without a committed revision records nothing', async () => {
    await expect(fixture({ expiresAt: 999 }).linker.admit(metadata, context())).rejects.toMatchObject({ code: 'stale_run' });
    const { linker, events } = fixture();
    await expect(linker.record(metadata, context({ stage: 'save' }))).rejects.toMatchObject({ code: 'invalid_input' });
    expect(events).toHaveLength(0);
  });

  test('malformed signal placement fails before tool work and changed signal retries conflict', async () => {
    const { linker } = fixture();
    await expect(linker.admit({ ...metadata, signal: 'cancelled' }, context())).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(linker.admit(metadata, context({ stage: 'signal' }))).rejects.toMatchObject({ code: 'invalid_input' });
    await linker.record({ ...metadata, signal: 'cancelled' }, context({ stage: 'signal' }));
    await expect(linker.admit({ ...metadata, signal: 'abandoned' }, context({ stage: 'signal' })))
      .rejects.toMatchObject({ code: 'idempotency_conflict' });
  });

  test('validations and metadata cannot bypass the existing write handler', async () => {
    const { linker, events } = fixture();
    const write = jest.fn(async () => { throw new Error('authoritative preview mismatch'); });
    const call = context({ stage: 'save', scope: 'projects:write' });
    const invoke = async () => {
      await linker.admit(metadata, call);
      const saved = await write();
      await linker.record(metadata, { ...call, committedRevision: saved });
    };
    await expect(invoke()).rejects.toThrow('authoritative preview mismatch');
    expect(write).toHaveBeenCalledTimes(1);
    expect(events).toHaveLength(0);
  });

  test('metadata stays outside signed preview bindings', async () => {
    process.env.MCP_PREVIEW_SIGNING_KEY = 'continuity-test-key';
    try {
      const binding = { user_id: 'owner', project_id: 'project', base_revision: 4, proposal_hash: 'proposal', request_id: 'request-a' };
      const token = signPreview(binding, 1000);
      await fixture().linker.record(metadata, context());
      expect(() => verifyPreview(token, binding, 1001)).not.toThrow();
      expect(() => verifyPreview(token, { ...binding, base_revision: 5 }, 1001)).toThrow();
      expect(() => verifyPreview(token, { ...binding, run_metadata: metadata }, 1001)).toThrow();
    } finally { delete process.env.MCP_PREVIEW_SIGNING_KEY; }
  });
});

describe('bounded public summaries and presentation', () => {
  test('rejects raw payload fields and oversized summaries instead of persisting them', () => {
    expect(runMetadataSchema.safeParse({ ...metadata, decision_summary: 'a'.repeat(601) }).success).toBe(false);
    expect(runMetadataSchema.safeParse({ ...metadata, reasoning: 'private' }).success).toBe(false);
    expect(() => sanitizeObservedSummary({ safe_arguments: { password: 'secret' } })).toThrow();
    expect(() => sanitizeObservedSummary({ effects: Array(9).fill('effect') })).toThrow();
  });

  test('removes credentials, links, markup, control characters, and private reasoning', () => {
    const text = publicSummary('Use <b>clearance</b>\u202e Bearer rsmcp_secret api_key=sk-secret https://example.com?token=x');
    expect(text).toContain('clearance');
    expect(text).not.toMatch(/rsmcp_secret|sk-secret|https:|<b>|\u202e/);
    expect(publicSummary('<analysis>private reasoning</analysis>')).toContain('omitted');
    expect(publicSummary('Arguments: {"password":"do-not-display"}')).toContain('omitted');
    expect(publicSummary('```json\nraw tool input\n```')).toContain('omitted');
    expect(publicSummary('Credentials password="do-not-display"')).not.toContain('do-not-display');
  });

  const entry = (sequence: number): TimelineEntry => ({ runId, sequence, stage: 'validation', confirmedAt: '2026-12-01T10:00:00Z',
    agentSummary: 'Keep access clear', observed: sanitizeObservedSummary({ effects: ['Preview ready'],
      checks: [{ code: 'access', status: 'passed', summary: 'Entry is clear' }], elapsed_ms: 200 }) });

  test('reconnect duplicates, out-of-order delivery, other runs, and malformed rows stay bounded', () => {
    const entries = [entry(2), entry(1), entry(2), { ...entry(3), runId: 'other' }, { ...entry(4), sequence: -1 }];
    expect(presentTimeline(entries, runId, 'activity').rows.map(e => e.sequence)).toEqual([1, 2]);
    expect(presentTimeline(Array.from({ length: 150 }, (_, i) => entry(i + 1)), runId, 'activity').rows).toHaveLength(100);
    expect(presentTimeline(entries, runId, 'decisions').rows[0].agentSummary).toBe('Keep access clear');
    expect(presentTimeline(entries, runId, 'checks').rows[0].observed.checks[0].status).toBe('passed');
  });

  test('feed defaults are normalized before rendering and unknown payloads are discarded', () => {
    const raw = { ...entry(1), observed: {}, raw_payload: 'never render', agentSummary: { secret: 'never render' } };
    const result = presentTimeline([raw as unknown as TimelineEntry], runId, 'activity');
    expect(result.rows[0].observed.checks).toEqual([]);
    expect(result.rows[0].agentSummary).toBeUndefined();
    expect(result.rows[0]).not.toHaveProperty('raw_payload');
  });

  test.each(['http://claude.ai/chat/'+runId, 'https://claude.ai.evil/chat/'+runId, 'https://claude.ai/chat/'+runId+'?token=x',
    'https://user:password@claude.ai/chat/'+runId, 'javascript:alert(1)', 'https://claude.ai/new'])('omits untrusted conversation URL %s', url => {
    expect(trustedClaudeConversationUrl(url)).toBeUndefined();
  });

  test('paused panel retains last confirmed activity and only approved link shape', () => {
    const html = renderToStaticMarkup(createElement(RunTimelinePanel, { runId, entries: [entry(1)], connection: 'paused', trustedConversationUrl: 'https://claude.ai/chat/'+runId }));
    expect(html).toContain('Following paused');
    expect(html).toContain('Last confirmed');
    expect(html).toContain('Verified effects');
    expect(html).toContain('Continue in Claude');
    expect(html).not.toContain('Agent-supplied rationale');
  });
});
