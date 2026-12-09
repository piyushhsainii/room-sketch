import { applyOperations, emptyDocument } from '../document';
import { parseDocument } from '../document-schema';
import { operationsSchema } from '../schemas';
import { payloadHash } from '../payload-hash';
import { inspectRequirements } from '../design-requirements';
import { projectFloorPlanToSceneJSON, sceneJSONToFloorPlanState } from '@/lib/workspace/floorPlanConvertor';

function setup() {
  const source = emptyDocument(), floor = source.projectFloorPlan.activeFloorId;
  const result = applyOperations(source, [
    { op: 'add_room', floor_id: floor, ref: 'lounge', label: 'Lounge', x: 0, z: 0, width: 8, depth: 6 },
    { op: 'place_furniture', floor_id: floor, ref: 'sofa', asset_id: 'sofa', x: 4, z: 3, rotation: 180,
      width: 3.6, depth: 1.15, material_id: 'leather-012', material_tint: '#8C8F93' },
  ], true);
  return { ...result, floor };
}

test('catalog leather, grey tint and larger sofa dimensions survive canonical and scene persistence', () => {
  const { document, refs } = setup();
  const canonical = parseDocument(JSON.parse(JSON.stringify(document)));
  const reloaded = sceneJSONToFloorPlanState(projectFloorPlanToSceneJSON(canonical.projectFloorPlan, canonical.sceneConfig));
  expect(reloaded.fp.furniture[0]).toMatchObject({ id: refs.sofa, materialId: 'leather-012', materialTint: '#8C8F93' });
  expect(reloaded.fp.furniture[0].targetWidth! * 1.3).toBeCloseTo(3.6);
  expect(inspectRequirements(canonical, undefined, [{ item: 'leather-012' }])[0].status).toBe('placed');
});

test('scene imports apply a furniture finish supplied only as material_id', () => {
  const { document } = setup();
  const scene = projectFloorPlanToSceneJSON(document.projectFloorPlan, document.sceneConfig);
  delete scene.furniture[0].materialId;
  scene.furniture[0].material_id = 'leather-012';
  const reloaded = sceneJSONToFloorPlanState(scene);
  expect(reloaded.fp.furniture[0].materialId).toBe('leather-012');
});

test('restyling and clearing finishes preserve IDs, geometry and stale-state checks', () => {
  const { document, floor, refs } = setup(), sofa = document.projectFloorPlan.floors[0].state.furniture[0];
  const styled = applyOperations(document, [{ op: 'move_furniture', floor_id: floor, id: refs.sofa,
    expected_hash: payloadHash(sofa), material_id: 'leather-026', material_tint: '#777777', width: 3.8 }], true).document;
  expect(styled.projectFloorPlan.floors[0].state.furniture[0]).toMatchObject({ id: refs.sofa, x: 4, z: 3, materialId: 'leather-026', materialTint: '#777777' });
  expect(() => applyOperations(styled, [{ op: 'move_furniture', floor_id: floor, id: refs.sofa,
    expected_hash: payloadHash(sofa), material_tint: '#111111' }], true)).toThrow('no longer matches');
  const originalColor = applyOperations(styled, [{ op: 'move_furniture', floor_id: floor, id: refs.sofa, material_tint: null }], true).document;
  expect(originalColor.projectFloorPlan.floors[0].state.furniture[0].materialTint).toBeUndefined();
  const cleared = applyOperations(styled, [{ op: 'move_furniture', floor_id: floor, id: refs.sofa, material_id: null }], true).document;
  expect(cleared.projectFloorPlan.floors[0].state.furniture[0].materialId).toBeUndefined();
  expect(cleared.projectFloorPlan.floors[0].state.furniture[0].materialTint).toBeUndefined();
  expect(sofa.materialId).toBe('leather-012');
});

test('invalid materials, unavailable premium finishes and tint without a material reject atomically', () => {
  const { document, floor, refs } = setup();
  for (const material_id of ['invented', 'marble-black'])
    expect(() => applyOperations(document, [{ op: 'move_furniture', floor_id: floor, id: refs.sofa, material_id }], true)).toThrow('unavailable for furniture');
  expect(() => applyOperations(document, [{ op: 'move_furniture', floor_id: floor, id: refs.sofa, material_id: 'leather-012' }], false)).toThrow('unavailable');
  expect(() => applyOperations(document, [{ op: 'move_furniture', floor_id: floor, id: refs.sofa, material_id: null, material_tint: '#111111' }], true)).toThrow('requires a selected');
  expect(() => operationsSchema.parse([{ op: 'move_furniture', floor_id: floor, id: refs.sofa, material_tint: 'grey' }])).toThrow();
  expect(document.projectFloorPlan.floors[0].state.furniture[0].materialTint).toBe('#8C8F93');
});

test('custom presets and rugs keep their explicit finish interfaces', () => {
  const source = emptyDocument(), floor = source.projectFloorPlan.activeFloorId;
  for (const asset_id of ['custom_model', 'gaming_rug_rect', 'cafe_counter'])
    expect(() => applyOperations(source, [{ op: 'place_furniture', floor_id: floor, ref: 'item', asset_id,
      x: 2, z: 2, rotation: 0, material_id: 'leather-012' }], true)).toThrow('built-in model furniture');
  expect(source.projectFloorPlan.floors[0].state.furniture).toHaveLength(0);
});
