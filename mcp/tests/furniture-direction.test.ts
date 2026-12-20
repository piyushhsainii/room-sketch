import { Vector3 } from 'three';
import { furnitureYaw } from '@/components/workspace/lib/furniture-transform';
import { applyOperations, emptyDocument } from '../document';
import { operationsSchema } from '../schemas';
import { furnitureCatalog } from '../catalog';

function build(...edits: object[]) {
  const doc = emptyDocument();
  const floor_id = doc.projectFloorPlan.floors[0].id;
  const operations = operationsSchema.parse(edits.map(edit => ({ floor_id, ...edit })));
  return applyOperations(doc, operations).document.projectFloorPlan.floors[0].state.furniture;
}

const bed = { op: 'place_furniture', ref: 'bed', asset_id: 'studio_bed_shell', x: 2, z: 1.2 };
const sofa = { op: 'place_furniture', ref: 'seat', asset_id: 'sofa_dune', x: 3, z: 5 };
const up = new Vector3(0, 1, 0);

test.each([
  ['north', 0, -1], ['south', 0, 1], ['east', 1, 0], ['west', -1, 0],
] as const)('headboard points %s in the editor', (headboard_wall, x, z) => {
  for (const asset_id of ['bed_single', bed.asset_id]) {
    const [item] = build({ ...bed, asset_id, headboard_wall });
    const head = new Vector3(0, 0, 1).applyAxisAngle(up, furnitureYaw(item.rotation));
    expect(head.x).toBeCloseTo(x);
    expect(head.z).toBeCloseTo(z);
  }
});

test('opposite and angled seats face the same target after relative movement', () => {
  const face_toward = { x: 3, z: 3 };
  const group = build({ ...sofa, face_toward },
    { ...sofa, ref: 'left', asset_id: 'armchair_dune', x: 1, z: 1, face_toward },
    { ...sofa, ref: 'right', asset_id: 'single_sofa', x: 4, z: 1 },
    { op: 'move_furniture', id: 'right', delta_x: 1, face_toward });
  for (const item of group) {
    const front = new Vector3(0, 0, -1).applyAxisAngle(up, furnitureYaw(item.rotation));
    expect(front.dot(new Vector3(3 - item.x, 0, 3 - item.z).normalize())).toBeCloseTo(1);
  }
});

test.each(['studio_chair_woven', 'desk_chair', 'gaming_chair', 'gaming_bean_bag'])('%s can aim east', asset_id => {
  const [seat] = build({ ...sofa, asset_id, face_toward: { x: 5, z: 5 } });
  const front = new Vector3(0, 0, asset_id.startsWith('gaming_') ? 1 : -1);
  expect(front.applyAxisAngle(up, furnitureYaw(seat.rotation)).x).toBeCloseTo(1);
});

test('numeric and omitted rotations remain compatible', () => {
  const [a, b] = build(bed, { ...sofa, rotation: -45 }, { op: 'move_furniture', id: 'seat', x: 4 });
  expect(a.rotation).toBe(0);
  expect(b.rotation).toBeCloseTo(-Math.PI / 4);
});

test.each([bed, sofa])('an omitted heading puts the back of $asset_id against the north wall', asset => {
  const room = { op: 'add_room', ref: 'room', label: 'Studio', x: 0, z: 0, width: 6, depth: 6 };
  const placement = { ...asset, depth: 2, z: 1.15 };
  expect(build(room, placement)[0].rotation).toBe(Math.PI);
  expect(build(room, { ...placement, rotation: 0 })[0].rotation).toBe(0);
  expect(build(room, { ...placement, z: 4.85 })[0].rotation).toBe(0);
  expect(build(room, placement, { op: 'move_furniture', id: asset.ref, z: 3 })[0].rotation).toBe(Math.PI);
});

test('rejects ambiguous or unsupported directions', () => {
  expect(() => build({ ...bed, rotation: 0, headboard_wall: 'north' })).toThrow('only one');
  expect(() => build({ ...sofa, headboard_wall: 'west' })).toThrow('requires a bed');
  expect(() => build({ ...sofa, face_toward: { x: 3, z: 5 } })).toThrow('away from');
});

test('catalog distinguishes the headboard and backrest from the front', () => {
  const catalog = furnitureCatalog();
  expect(catalog.find(item => item.id === bed.asset_id)).toMatchObject({ headboard_at_zero: '+Z/south' });
  expect(catalog.find(item => item.id === sofa.asset_id)).toMatchObject({ backrest_at_zero: '+Z/south' });
});
