import { lightFrame, stripLightingBudget } from '@/components/workspace/lib/rgb-lighting';
import { resolveLightTransform } from '@/components/workspace/lib/lights/resolveLightPosition';
import { projectFloorPlanToSceneJSON, sceneJSONToFloorPlanState } from '@/lib/workspace/floorPlanConvertor';
import { applyOperations, emptyDocument } from '../document';

function gamingRoom() {
  const source = emptyDocument();
  const floor_id = source.projectFloorPlan.activeFloorId;
  const design = applyOperations(source, [
    { op: 'add_room', floor_id, ref: 'room', label: 'Gaming Room', x: 0, z: 0, width: 5, depth: 4 },
    { op: 'add_room', floor_id, ref: 'other', label: 'Study', x: 5, z: 0, width: 4, depth: 4 },
    { op: 'place_furniture', floor_id, ref: 'desk', asset_id: 'gaming_desk', x: 2, z: 1, rotation: 0 },
    { op: 'add_light', floor_id, ref: 'desk_strip', type: 'shelf_strip', width: 1, mode: 'rainbow', color: '#A855F7',
      indoor_anchor: { kind: 'underside', targetId: 'desk' } },
    { op: 'add_light', floor_id, ref: 'cove', type: 'shelf_strip', indoor_anchor: { kind: 'room_edge', targetId: 'room', side: 'north', position: 2, level: 'cove' } },
    { op: 'add_light', floor_id, ref: 'study_strip', type: 'shelf_strip', anchor: { kind: 'room_wall', room_id: 'other', wall: 'north', position: 2 } },
  ]);
  return { ...design, floor_id };
}

test('desk mounts track the host while room-edge mounts use the cove height, and scene serialization preserves both', () => {
  const { document, refs, floor_id } = gamingRoom();
  const initial = document.projectFloorPlan.floors[0].state;
  const deskStrip = initial.lights[0];
  expect(resolveLightTransform(deskStrip, initial)?.pos).toEqual([2, .65, 1]);
  expect(resolveLightTransform(initial.lights[1], initial)?.pos[1]).toBeCloseTo(initial.roomHeight - .16);
  const moved = applyOperations(document, [{ op: 'move_furniture', floor_id, id: refs.desk, x: 3 }]).document;
  const encoded = projectFloorPlanToSceneJSON(moved.projectFloorPlan, moved.sceneConfig);
  const restored = sceneJSONToFloorPlanState(JSON.parse(JSON.stringify(encoded))).fp;
  expect(restored.lights[0]).toMatchObject({ mode: 'rainbow', indoorAnchor: { kind: 'underside', targetId: refs.desk } });
  expect(resolveLightTransform(restored.lights[0], restored)?.pos).toEqual([3, .65, 1]);
  expect(restored.lights[1]).toMatchObject({ indoorAnchor: { kind: 'room_edge', level: 'cove' } });
});

test('bounds strip widths by their host and refuses to remove an occupied mount', () => {
  const { document, refs, floor_id } = gamingRoom();
  expect(() => applyOperations(document, [{ op: 'add_light', floor_id, ref: 'wide', type: 'shelf_strip', width: 3,
    indoor_anchor: { kind: 'underside', targetId: refs.desk } }])).toThrow('does not fit');
  expect(() => applyOperations(document, [{ op: 'remove_entity', floor_id, id: refs.desk, kind: 'furniture' }])).toThrow('mounted');
});

test('moods only affect shelf strips inside the chosen room and a strip can be edited independently', () => {
  const { document, refs, floor_id } = gamingRoom();
  const edited = applyOperations(document, [
    { op: 'set_lighting_mood', floor_id, room_id: refs.room, mood: 'off' },
    { op: 'update_light', floor_id, id: refs.cove, color: '#AA88FF', intensity: 1, mode: 'breathing' },
  ]).document.projectFloorPlan.floors[0].state.lights;
  expect(edited[0].intensity).toBe(0);
  expect(edited[1]).toMatchObject({ color: '#AA88FF', intensity: 1, mode: 'breathing' });
  expect(edited[2]).toEqual(document.projectFloorPlan.floors[0].state.lights[2]);
  expect(document.projectFloorPlan.floors[0].state.lights[0].intensity).toBeGreaterThan(0);
});

test('supports deterministic effects and caps real light across floors by quality', () => {
  expect(lightFrame('breathing', 0).gain).toBeCloseTo(.35);
  expect(lightFrame('breathing', 2).gain).toBeCloseTo(1);
  expect(lightFrame('rainbow', 6).hue).toBe(.5);
  expect(lightFrame('music_reactive', 2).gain).toBe(0);
  const { document } = gamingRoom();
  const sample = document.projectFloorPlan.floors[0].state;
  const floors = Array.from({ length: 4 }, (_, index) => ({ ...sample, lights: sample.lights.map(light => ({ ...light, id: `${index}-${light.id}` })) }));
  expect(stripLightingBudget(floors, 'performance').size).toBe(0);
  expect(stripLightingBudget(floors, 'balanced').size).toBe(4);
  expect(stripLightingBudget(floors, 'high').size).toBe(8);
});
