import { applyOperations, emptyDocument } from '../document';
import { furnishingOperations, getArchetype } from '../archetypes';
import { getCatalogItem } from '../catalog-search';
import { seatFront } from '@/components/workspace/lib/furniture-transform';
import { checkLayout, getScene } from '../scene-inspection';
import { renderPreview } from '../preview';

test.each([
  ['sofa_dune', 90, '-Z/north'], ['sofa', 90, '-Z/north'], ['sofa_l', 90, '-Z/north'],
  ['armchair_cognac', 90, '-Z/north'], ['studio_chair_sling', 90, '-Z/north'],
  ['studio_dining_banquette', 90, '-Z/north'], ['timberline_booth', 90, '-Z/north'], ['cafe_banquette', 270, '+Z/south'],
])('the catalog and targeted placement agree for %s', (type, degrees, facingAtZero) => {
  const document = emptyDocument();
  const { id: floor_id } = document.projectFloorPlan.floors[0];
  const { document: placed } = applyOperations(document, [
    { op: 'place_furniture', floor_id, ref: 'seat', asset_id: type, x: 2, z: 2, face_toward: { x: 5, z: 2 } },
  ]);
  const item = placed.projectFloorPlan.floors[0].state.furniture[0];
  expect(item.rotation * 180 / Math.PI).toBeCloseTo(degrees);
  expect(getScene(placed, { floor: floor_id, fields: ['furniture'], limit: 5 }).entities[0]).toMatchObject({
    facing_direction: { x: 1, z: 0 },
  });
  expect(getCatalogItem(type, 'furniture', true)).toMatchObject({ facing_at_zero: facingAtZero, supports_face_toward: true });
});

test('coordinate aiming also works diagonally, accounts for existing yaw offsets, and uses the new center when moved', () => {
  const source = emptyDocument();
  const floor_id = source.projectFloorPlan.floors[0].id;
  const base = applyOperations(source, [
    { op: 'place_furniture', floor_id, ref: 'seat', asset_id: 'sofa_moss', x: 2, z: 2, rotation: -90 },
  ]).document;
  const item = base.projectFloorPlan.floors[0].state.furniture[0];
  item.rotationOffset = .21;
  const changed = applyOperations(base, [
    { op: 'move_furniture', floor_id, id: item.id, x: 3, z: 4, face_toward: { x: 5, z: 6 } },
  ]).document.projectFloorPlan.floors[0].state.furniture[0];
  expect(seatFront(changed)?.x).toBeCloseTo(Math.SQRT1_2);
  expect(seatFront(changed)?.z).toBeCloseTo(Math.SQRT1_2);
  expect(changed.rotationOffset).toBe(.21);
  expect(item.rotation).toBe(-Math.PI / 2);
});

test('an explicit rotation, default angle, and unrelated edits preserve existing contracts', () => {
  const source = emptyDocument();
  const floor_id = source.projectFloorPlan.floors[0].id;
  const { document: base } = applyOperations(source, [
    { op: 'place_furniture', floor_id, ref: 'seat', asset_id: 'cafe_banquette', x: 2, z: 3, rotation: -90 },
    { op: 'place_furniture', floor_id, ref: 'table', asset_id: 'coffee_table', x: 4, z: 3 },
  ]);
  const [seat, table] = base.projectFloorPlan.floors[0].state.furniture;
  expect(seat.rotation).toBe(-Math.PI / 2);
  expect(table.rotation).toBe(0);
  const { document: moved } = applyOperations(base, [
    { op: 'move_furniture', floor_id, id: seat.id, x: 3 },
  ]);
  expect(moved.projectFloorPlan.floors[0].state.furniture[0].rotation).toBe(-Math.PI / 2);
  expect(base.projectFloorPlan.floors[0].state.furniture[0].x).toBe(2);
});

test('aiming rejects explicit angles, centered targets and objects without a front', () => {
  const source = emptyDocument();
  const floor_id = source.projectFloorPlan.floors[0].id;
  const place = { op: 'place_furniture' as const, floor_id, ref: 'seat', asset_id: 'sofa_dune', x: 2, z: 2 };
  expect(() => applyOperations(source, [{ ...place, rotation: 0, face_toward: { x: 5, z: 2 } }])).toThrow(/face_toward or rotation/);
  expect(() => applyOperations(source, [{ ...place, face_toward: { x: 2, z: 2 } }])).toThrow(/differ from the center/);
  expect(() => applyOperations(source, [{ ...place, asset_id: 'coffee_table', face_toward: { x: 5, z: 2 } }])).toThrow(/requires directional seating/);
});

test('cafe regression: distinguish the inward booth from the inverted opposite chair', () => {
  const source = emptyDocument();
  const floor_id = source.projectFloorPlan.floors[0].id;
  const { document: cafe } = applyOperations(source, [
    { op: 'add_room', floor_id, ref: 'room', label: 'Cafe', x: 0, z: 0, width: 14, depth: 8, wall_thickness: .15, wall_type: 'solid' },
    { op: 'place_furniture', floor_id, ref: 'booth', asset_id: 'cafe_banquette', x: 11.4, z: 2, rotation: 90 },
    { op: 'place_furniture', floor_id, ref: 'table', asset_id: 'studio_dining_petite', x: 10.37, z: 2 },
    { op: 'place_furniture', floor_id, ref: 'chair', asset_id: 'studio_chair_sling', x: 9.27, z: 2, rotation: -90 },
  ]);
  const [booth, table, chair] = cafe.projectFloorPlan.floors[0].state.furniture;
  expect(checkLayout(cafe, { rules: ['dining_seating'] }).issues).toMatchObject([{ entity_ids: [table.id, chair.id] }]);
  const corrected = applyOperations(cafe, [
    { op: 'move_furniture', floor_id, id: chair.id, face_toward: { x: table.x, z: table.z } },
  ]).document;
  expect(corrected.projectFloorPlan.floors[0].state.furniture[0]).toEqual(booth);
  expect(checkLayout(corrected, { rules: ['dining_seating'] }).issues).toEqual([]);
  expect(renderPreview(corrected, floor_id, true)).toMatch(/data-seat-front=""[^>]+translate\(9\.27 2\) rotate\(0\)/);
});

test('the cafe archetype points its opposite chairs into their actual table', () => {
  const source = emptyDocument();
  const floor_id = source.projectFloorPlan.floors[0].id;
  const { document: cafe } = applyOperations(source, furnishingOperations(getArchetype('cafe'), {
    floorId: floor_id, roomId: 'cafe', bounds: { x: 2, z: 5, width: 10, depth: 8 },
  }));
  const furniture = cafe.projectFloorPlan.floors[0].state.furniture;
  const table = furniture.find(item => item.type === 'studio_dining_petite')!;
  const chairs = furniture.filter(item => item.type === 'studio_chair_woven');
  expect(chairs).toHaveLength(2);
  expect(chairs.map(chair => Math.sign(seatFront(chair)!.z))).toEqual(chairs.map(chair => Math.sign(table.z - chair.z)));
  expect(checkLayout(cafe, { rules: ['dining_seating'] }).issues).toEqual([]);
});
