import type { DesignDocument } from '@/mcp/document';
import { compareSnapshots } from '@/lib/workspace/compare-snapshots';

export const MAX_CHECKPOINT_BYTES = 4 * 1024 * 1024;
export const MAX_CHECKPOINT_ENTITIES = 25_000;
export const MAX_CHECKPOINTS_PER_RUN = 3;

export type LiveCheckpoint = {
  runId: string;
  version: number;
  sequence: number;
  document: DesignDocument;
  affectedEntityIds: string[];
  createdAt: string;
};

export type CheckpointRead = { checkpoint: LiveCheckpoint | null; version: number };
export type CheckpointInput = Omit<LiveCheckpoint, 'version' | 'createdAt'>;

/** Reuse unchanged floors so memoized geometry and loaded assets survive a refresh. */
export function reconcileCheckpoint(previous: LiveCheckpoint | null, next: LiveCheckpoint): LiveCheckpoint {
  if (!previous || previous.runId !== next.runId) return next;
  const before = new Map(previous.document.projectFloorPlan.floors.map(floor => [floor.id, floor]));
  const affectedEntityIds = next.affectedEntityIds.length ? next.affectedEntityIds
    : compareSnapshots(previous.document, next.document).entities.filter(entity => entity.action !== 'removed').map(entity => entity.id).filter(Boolean);
  return { ...next, affectedEntityIds, document: { ...next.document,
    sceneConfig: JSON.stringify(previous.document.sceneConfig) === JSON.stringify(next.document.sceneConfig)
      ? previous.document.sceneConfig : next.document.sceneConfig,
    projectFloorPlan: { ...next.document.projectFloorPlan,
      floors: next.document.projectFloorPlan.floors.map(floor => {
        const old = before.get(floor.id);
        return old && JSON.stringify(old) === JSON.stringify(floor) ? old : floor;
      }),
    },
  } };
}

export function checkpointFloor(checkpoint: LiveCheckpoint, selected: string | null, following: boolean) {
  const plan = checkpoint.document.projectFloorPlan;
  const desired = following ? plan.activeFloorId : selected;
  return plan.floors.find(floor => floor.id === desired) ?? plan.floors[0];
}
