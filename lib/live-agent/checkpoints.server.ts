import 'server-only';
import { adminClient } from '@/mcp/auth';
import type { DesignDocument } from '@/mcp/document';
import { validateCheckpointDocument } from './checkpoint-validation';
import type { LiveCheckpoint } from './checkpoint-types';

export const liveCheckpointsEnabled = () => process.env.LIVE_AGENT_CHECKPOINTS === 'true';
export type CompletedCheckpointBatch = {
  runId: string; ownerId: string; document: DesignDocument; batchIndex: number; final?: boolean;
  affectedEntityIds?: string[];
};

/** Phase 1's CompletedBatchHook accepts this function directly. No project writes. */
export async function writeCompletedBatchCheckpoint(batch: CompletedCheckpointBatch): Promise<void> {
  if (!liveCheckpointsEnabled()) return;
  const document = validateCheckpointDocument(batch.document);
  const { error } = await adminClient().rpc('agent_write_checkpoint', {
    p_run: batch.runId, p_owner: batch.ownerId, p_batch: batch.batchIndex, p_final: !!batch.final,
    p_document: document, p_affected: [...new Set(batch.affectedEntityIds ?? [])].slice(0, 500),
  }).abortSignal(AbortSignal.timeout(1500));
  if (error) throw new Error('Could not write private build checkpoint.');
}

/** Coalesce overlapping hooks in each worker; Postgres also rejects stale batches across workers. */
export function createCheckpointBatchHook(write = writeCompletedBatchCheckpoint) {
  const queues = new Map<string, { pending: CompletedCheckpointBatch | null; active: Promise<void> }>();
  return (batch: CompletedCheckpointBatch): Promise<void> => {
    if (write === writeCompletedBatchCheckpoint && !liveCheckpointsEnabled()) return Promise.resolve();
    if (!Number.isSafeInteger(batch.batchIndex) || batch.batchIndex < 0) return Promise.reject(new Error('Invalid batch index.'));
    const immutable = { ...batch, document: validateCheckpointDocument(batch.document) };
    const key = `${batch.ownerId}:${batch.runId}`;
    const existing = queues.get(key);
    const ordinal = (value: CompletedCheckpointBatch) => value.batchIndex * 2 + Number(!!value.final);
    if (existing) {
      if (!existing.pending || ordinal(immutable) > ordinal(existing.pending)) existing.pending = immutable;
      return existing.active;
    }
    const queue = { pending: immutable as CompletedCheckpointBatch | null, active: Promise.resolve() };
    queues.set(key, queue);
    queue.active = (async () => {
      // Start after active has been assigned, including synchronous mock writers.
      await Promise.resolve();
      let failure: unknown;
      try {
        while (queue.pending) {
          const next = queue.pending; queue.pending = null;
          try { await write(next); } catch (error) { failure = error; }
        }
        if (failure) throw failure;
      } finally { queues.delete(key); }
    })();
    return queue.active;
  };
}

export type CheckpointRow = { run_id: string; version: number; sequence: number; document: DesignDocument;
  affected_entity_ids: string[]; created_at: string };
export function checkpointFromRow(row: CheckpointRow): LiveCheckpoint {
  return { runId: row.run_id, version: row.version, sequence: row.sequence, document: row.document,
    affectedEntityIds: row.affected_entity_ids, createdAt: row.created_at };
}
