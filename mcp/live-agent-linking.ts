import 'server-only';
import { authorize, type McpPrincipal } from './auth';
import { McpToolError } from './errors';
import { revisionSchema } from './schemas';
import { publicSummary, runMetadataSchema, sanitizeObservedSummary, type ObservedSummary } from '../lib/live-agent/continuity-validation';

export type LinkedStage = 'preview' | 'revision' | 'validation' | 'save' | 'signal';
export type ContinuityRun = {
  id: string; ownerId: string; projectId: string | null; baseRevision: string | null;
  status: 'active' | 'saved' | 'cancelled' | 'abandoned' | 'inactive';
  expiresAt: number;
};
export type LinkedEvent = {
  runId: string; requestId: string; stage: LinkedStage; fingerprint: string;
  observed: ObservedSummary; agentSummary?: string;
  committedRevision?: string; signal?: 'cancelled' | 'abandoned';
};
export interface ContinuityTransaction {
  run: ContinuityRun | null;
  receipt(requestId: string, stage: LinkedStage): Promise<LinkedEvent | null>;
  /** Atomic unique (run_id, request_id, stage), event sequence increment, and terminal status update. */
  append(event: LinkedEvent): Promise<LinkedEvent>;
}
export interface ContinuityStore {
  /** Lock run row in Postgres; owner-filtered query; rollback callback failures. Never use an in-memory production store. */
  transaction<T>(runId: string, ownerId: string, work: (tx: ContinuityTransaction) => Promise<T>): Promise<T>;
}
export type LinkContext = {
  principal: McpPrincipal;
  projectId: string | null; baseRevision: string | null;
  /** Revision observed before tool work; a successful save changes the persisted revision afterwards. */
  currentRevision: string | null;
  scope: 'projects:read' | 'projects:write';
  requestId: string; stage: LinkedStage;
  /** Server-generated hash of the actual tool input, excluding transport metadata. */
  fingerprint: string;
  /** Only server-observed results, never copy these from client metadata. */
  observed: unknown;
  committedRevision?: string;
};

export const liveAgentContinuityEnabled = () => process.env.LIVE_AGENT_SYNC === 'true' && process.env.LIVE_AGENT_CONTINUITY === 'true';

/** Called after normal tool auth and successful work (save only AFTER authoritative commit).
 * Optional observation/storage failures may be isolated by the host; auth/metadata failures must not be swallowed.
 * Admission below must also run before linked work so invalid references fail before mutations.
 */
export function createRunLinker(store: ContinuityStore, enabled = liveAgentContinuityEnabled(), now = () => Date.now()) {
  async function visit<T>(metadata: unknown, context: LinkContext, work: (tx: ContinuityTransaction, parsed: ReturnType<typeof runMetadataSchema.parse>) => Promise<T>) {
    if (!enabled || metadata === undefined) return undefined;
    const parsed = runMetadataSchema.safeParse(metadata);
    if (!parsed.success) throw new McpToolError('invalid_input', 'Invalid run metadata.');
    if ((context.stage === 'signal') !== Boolean(parsed.data.signal))
      throw new McpToolError('invalid_input', 'Cancellation or abandonment requires a signal event.');
    authorize(context.principal, context.scope, context.projectId ?? undefined);
    if (!context.projectId && context.principal.projectIds !== null)
      throw new McpToolError('not_found', 'Run not found or not authorized.');
    return store.transaction(parsed.data.run_ref, context.principal.userId, async tx => {
      const run = tx.run;
      if (!run || run.ownerId !== context.principal.userId || run.projectId !== context.projectId)
        throw new McpToolError('not_found', 'Run not found or not authorized.');
      if (run.baseRevision !== context.baseRevision)
        throw new McpToolError('revision_conflict', 'Run base revision changed. Start a separate attempt.');
      return work(tx, parsed.data);
    });
  }
  function active(tx: ContinuityTransaction, context: LinkContext) {
    if (tx.run!.status !== 'active' || tx.run!.expiresAt <= now())
      throw new McpToolError('stale_run', 'Run is inactive. Start a separate attempt.');
    if (context.currentRevision !== context.baseRevision)
      throw new McpToolError('revision_conflict', 'Project changed. Start a separate attempt against the latest revision.');
  }
  async function replay(tx: ContinuityTransaction, context: LinkContext, signal?: 'cancelled' | 'abandoned') {
    const prior = await tx.receipt(context.requestId, context.stage);
    if (prior && (prior.fingerprint !== context.fingerprint || prior.signal !== signal))
      throw new McpToolError('idempotency_conflict', 'Request ID was already used with different arguments.');
    return prior;
  }
  return {
    /** Perform before calling existing preview/validation/write handlers. Does not replace their safeguards. */
    async admit(metadata: unknown, context: LinkContext) {
      return visit(metadata, context, async (tx, parsed) => { if (!await replay(tx, context, parsed.signal)) active(tx, context); return tx.run!.id; });
    },
    async record(metadata: unknown, context: LinkContext) {
      return visit(metadata, context, async (tx, parsed) => {
        const prior = await replay(tx, context, parsed.signal);
        if (prior) return prior;
        active(tx, context);
        if (context.stage === 'save' && (!context.committedRevision || !revisionSchema.safeParse(context.committedRevision).success || context.committedRevision === context.baseRevision))
          throw new McpToolError('invalid_input', 'Saved activity requires a committed revision.');
        const event: LinkedEvent = { runId: tx.run!.id, requestId: context.requestId, stage: context.stage,
          fingerprint: context.fingerprint, observed: sanitizeObservedSummary(context.observed),
          ...(parsed.decision_summary && { agentSummary: publicSummary(parsed.decision_summary) }),
          ...(context.stage === 'save' && { committedRevision: context.committedRevision }),
          ...(parsed.signal && { signal: parsed.signal }) };
        return tx.append(event);
      });
    },
  };
}
