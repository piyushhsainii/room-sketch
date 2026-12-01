import { DEFAULT_FP } from '@/components/workspace/lib/constants';
import type { CheckpointRead, LiveCheckpoint } from './checkpoint-types';

export const FIXTURE_RUN_ID = '00000000-0000-4000-8000-000000000002';

/** Local-only fixture. The production checkpoint endpoint never serves fixtures. */
export function checkpointFixture(version = 1, fortress = false): LiveCheckpoint {
  const room = { id: 'hall', x: 0, z: 0, width: fortress ? 18 : 6, depth: fortress ? 15 : 5, label: fortress ? 'Great Hall' : 'Living room' };
  const towers = fortress ? [[-4, -4], [18, -4], [-4, 15], [18, 15]].map(([x, z], index) => ({
    id: `tower-${index}`, x, z, width: 4, depth: 4, label: `Tower ${index + 1}`,
  })) : [];
  const state = { ...structuredClone(DEFAULT_FP), rooms: [room, ...towers] };
  const floors = [{ id: 'ground', label: 'Ground floor', order: 0, elevation: 0, visible: true, state }];
  if (fortress && version >= 2) floors.push({ id: 'upper', label: 'Upper floor', order: 1, elevation: 2.7, visible: true,
    state: { ...structuredClone(DEFAULT_FP), rooms: [{ ...room, id: 'upper-hall', label: 'Upper Hall' },
      ...towers.map(tower => ({ ...tower, id: `upper-${tower.id}` }))] } });
  if (version >= 3) state.rooms.push({ ...room, id: 'side-room', x: room.width, width: 4, label: 'Side room' });
  return { runId: FIXTURE_RUN_ID, version, sequence: version, createdAt: new Date(0).toISOString(),
    affectedEntityIds: version >= 3 ? ['side-room'] : [fortress && version >= 2 ? 'upper-hall' : 'hall'],
    document: { revision: null, projectFloorPlan: { floors, activeFloorId: floors.at(-1)!.id,
      viewMode: 'single', showUnderlay: false, roof: { type: 'none', visible: false } },
      sceneConfig: { ambientIntensity: .6, wallRoughness: .85, wallTextured: true, showFurniture: true,
        showLabels: true, fogEnabled: false, doorStyle: 'wood_oak', globalFloorMaterial: 'plain', rooms: [], lights: [] } },
  };
}

export function fixtureCheckpointReader(fortress = false) {
  let version = 0;
  return async (_after: number, signal: AbortSignal): Promise<CheckpointRead> => {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    version = Math.min(3, version + 1);
    return { version, checkpoint: checkpointFixture(version, fortress) };
  };
}
