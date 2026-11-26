import type { RevisionSummary } from '@/lib/workspace/revision-types';
import type { Operation } from './schemas';

export const historyEnabled = () => (process.env.MCP_REVISION_HISTORY ?? String(process.env.NODE_ENV !== 'production')) === 'true';
export const autoRebaseEnabled = () => (process.env.MCP_AUTO_REBASE ?? String(process.env.NODE_ENV !== 'production')) === 'true';
export const revisionKey = (revision: string | null) => revision ?? '';

export function combineRevisionSummaries(summaries: RevisionSummary[], incomplete = false): RevisionSummary {
  const combined: RevisionSummary = { entities: [], counts: { added: 0, modified: 0, removed: 0 }, more: incomplete };
  for (const summary of summaries) {
    combined.more ||= summary.more || combined.entities.length + summary.entities.length > 100;
    combined.entities.push(...summary.entities.slice(0, 100 - combined.entities.length));
    for (const action of ['added', 'modified', 'removed'] as const) combined.counts[action] += summary.counts[action];
  }
  return combined;
}

// These edits read their own furniture and rectangular room geometry for
// validation. Any non-furniture change may affect shared geometry or anchors.
export function rebaseOverlap(operations: Operation[], summary: RevisionSummary): string[] | null {
  if (summary.more || operations.some(operation => operation.op !== 'move_furniture')) return null;
  const ids = summary.entities.filter(change => change.kind !== 'furniture' ||
    operations.some(operation => operation.op === 'move_furniture' &&
      change.floor_id === operation.floor_id && change.id === operation.id));
  return Array.from(new Set(ids.map(change => change.id || change.kind)));
}
