import { bboxForEntity } from '@/lib/helpers';
import type { RevisionEntityChange } from '@/lib/workspace/revision-types';
import type { FloorPlanState } from './constants';

export function revisionMarkers(floor: FloorPlanState, floorId: string, changes?: RevisionEntityChange[]) {
  const ids = new Set(changes?.filter(change =>
    change.floor_id === floorId && change.action !== 'removed' && change.kind !== 'floor').map(change => change.id));
  return Array.from(ids).flatMap(id => {
    const bounds = bboxForEntity(floor, id);
    if (!bounds) return [];
    const { minX, minZ, maxX, maxZ } = bounds;
    return [{ id, x: (minX + maxX) / 2, z: (minZ + maxZ) / 2,
      radius: Math.max(0.22, Math.min(1.4, Math.hypot(maxX - minX, maxZ - minZ) / 2)) }];
  });
}
