import { readFileSync } from 'node:fs';
import { applyOperations, emptyDocument } from '../document';
import { furnitureCatalog } from '../catalog';
import { projectFloorPlanToSceneJSON, sceneJSONToFloorPlanState } from '@/lib/workspace/floorPlanConvertor';
import { CURTAIN_ASSETS, curtainDrawScale, curtainIsOpen } from '@/components/workspace/lib/curtain-placement';
import type { Operation } from '../schemas';

test.each(CURTAIN_ASSETS)('$type ships a lightweight Blender GLB with fabric morphs', ({ type }) => {
  expect(furnitureCatalog()).toContainEqual(expect.objectContaining({ id: type, mount: 'window' }));
  const bytes = readFileSync(`public/models/${type}.glb`);
  expect(bytes.toString('ascii', 0, 4)).toBe('glTF');
  expect(bytes.length).toBeLessThan(320_000);
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  expect(gltf.nodes.flatMap((node: { extras?: { curtain_side?: number } }) => node.extras?.curtain_side ?? []).sort()).toEqual([-1, 1]);
  expect(gltf.meshes.filter((mesh: { extras?: { targetNames?: string[] } }) =>
    mesh.extras?.targetNames?.includes('Fabric Wave'))).toHaveLength(2);
});

test('authored poses stay open for linen and closed for blackout until toggled', () => {
  expect(curtainIsOpen('curtain_linen')).toBe(true);
  expect(curtainIsOpen('curtain_blackout')).toBe(false);
  expect(curtainDrawScale('curtain_linen', false)).toBeGreaterThan(1);
  expect(curtainDrawScale('curtain_blackout', true)).toBeLessThan(1);
});

test('window refs fit and serialize a curtain on the interior face', () => {
  const source = emptyDocument();
  const floor_id = source.projectFloorPlan.floors[0].id;
  source.projectFloorPlan.activeFloorId = floor_id;
  const operations: Operation[] = [
    { op: 'add_room', floor_id, ref: 'bedroom', label: 'Bedroom', x: 0, z: 0, width: 4, depth: 3 },
    { op: 'add_opening', floor_id, ref: 'window', room_id: 'bedroom', type: 'window', wall: 'east',
      position: 1.5, width: 1.2, height: 1.15, sill_height: .9 },
  ];
  const curtain: Operation = { op: 'place_furniture', floor_id, ref: 'curtain', asset_id: 'curtain_linen',
    x: 3.75, z: 1.8, rotation: 0, window_id: 'window' };
  const { document } = applyOperations(source, [...operations, curtain]);
  document.projectFloorPlan.floors[0].state.furniture[0].curtainOpen = false;
  const scene = projectFloorPlanToSceneJSON(document.projectFloorPlan, document.sceneConfig);
  const mounted = sceneJSONToFloorPlanState(scene).fp.furniture[0];
  expect(mounted.x).toBeLessThan(4);
  expect(mounted.z).toBeCloseTo(1.5);
  expect(mounted.rotation).toBeCloseTo(Math.PI / 2);
  expect(mounted.targetWidth).toBeCloseTo(1.56);
  expect(mounted.heightOffset).toBeCloseTo(.035);
  expect(mounted.targetHeight).toBeCloseTo(2.175);
  expect(mounted.curtainOpen).toBe(false);
  expect(() => applyOperations(source, [operations[0], { ...curtain, window_id: undefined }])).toThrow('vertical window');
});

test('open passages accept fitted linen curtains without a window reference', () => {
  const source = emptyDocument();
  const floor_id = source.projectFloorPlan.floors[0].id;
  const { document } = applyOperations(source, [
    { op: 'add_room', floor_id, ref: 'dining', label: 'Dining Room', x: 6.1, z: 5.9, width: 4, depth: 5.4 },
    { op: 'add_opening', floor_id, ref: 'passage', room_id: 'dining', type: 'opening', wall: 'west',
      position: 2.46, width: 4.32, height: 2.15, sill_height: 0 },
    { op: 'place_furniture', floor_id, ref: 'linen', asset_id: 'curtain_linen', x: 6.2, z: 8.4, rotation: 0 },
  ]);
  const fitted = document.projectFloorPlan.floors[0].state.furniture[0];
  expect(fitted.targetWidth).toBeCloseTo(4.68);
  expect(fitted.z).toBeCloseTo(8.36);
  expect(fitted.x).toBeGreaterThan(6.1);
});
