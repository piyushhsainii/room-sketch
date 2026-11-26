import { applyOperations, emptyDocument, summarize } from '../document';
import { projectFloorPlanToSceneJSON, sceneJSONToFloorPlanState } from '@/lib/workspace/floorPlanConvertor';
import type { SceneJSON, SceneRoom } from '@/types/workspace';

const legacyRoom: SceneRoom = {
  id: 'room_1', name: 'Legacy room', height: 2.7,
  shape: [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 5, z: 4 }, { x: 0, z: 4 }],
  floor_material: 'wood', wall_material: 'paint', wall_color: '#FFFFFF',
  doors: [{ wall: 'north', position: 2, width: 0.9 }],
  windows: [{ wall: 'east', position: 2, width: 1.2, height: 1.1, sillHeight: 0.9 },
    { id: 'legacy-opening-0-0-window-0', wall: 'south', position: 2, width: 1.2, height: 1.1, sillHeight: 0.9 }],
};

test('legacy opening IDs are stable across loads and floors and preserve authored IDs', () => {
  const legacy: SceneJSON = { rooms: [legacyRoom], stairs: [], furniture: [], outdoor_objects: [], extracted_at: '', floorplan_url: '' };
  const payload = { ...legacy, floors: [
    { ...legacy, id: 'ground', label: 'Ground', order: 0, elevation: 0, visible: true },
    { ...legacy, rooms: [{ ...legacyRoom, windows: legacyRoom.windows.slice(0, 1) }], id: 'upper', label: 'Upper', order: 1, elevation: 2.7, visible: true },
  ] };
  const ids = () => sceneJSONToFloorPlanState(structuredClone(payload)).projectFloorPlan.floors
    .flatMap(floor => floor.state.openings.map(opening => opening.id));
  const first = ids();
  expect(first).toEqual(ids());
  expect(new Set(first).size).toBe(5);
  expect(first[2]).toBe('legacy-opening-0-0-window-0');
  expect(sceneJSONToFloorPlanState(legacy).fp.openings.map(opening => opening.id)).toEqual(first.slice(0, 3));
});

test('umbrella tilt converts MCP degrees to editor radians and back after scene reload', () => {
  const source = emptyDocument();
  const floor_id = source.projectFloorPlan.activeFloorId;
  const { document } = applyOperations(source, [
    { op: 'place_outdoor', floor_id, ref: 'umbrella', type: 'patio_umbrella', x: 3, z: 4, rotation: 0, tilt: -23 },
  ]);
  expect(document.projectFloorPlan.floors[0].state.outdoorObjects[0].tilt).toBeCloseTo(-23 * Math.PI / 180);
  const json = projectFloorPlanToSceneJSON(document.projectFloorPlan, document.sceneConfig);
  const restored = sceneJSONToFloorPlanState(JSON.parse(JSON.stringify(json)));
  expect(restored.fp.outdoorObjects[0].tilt).toBeCloseTo(-23 * Math.PI / 180);
  expect(summarize({ ...document, ...restored }).floors[0].outdoor[0].tilt).toBeCloseTo(-23);
});
