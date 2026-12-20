import { getFurnitureFootprintFor } from '@/components/workspace/lib/furniture-constants';
import { applyOperations, emptyDocument, validateDocument } from '../document';
import { renderPreview } from '../preview';
import { furnitureCatalog } from '../catalog';
import { operationsSchema, tokenInputSchema } from '../schemas';
import type { Operation } from '../schemas';
import { projectFloorPlanToSceneJSON, sceneJSONToFloorPlanState } from '@/lib/workspace/floorPlanConvertor';
import { parseDocument } from '../document-schema';
import { customFurnitureSize } from '@/components/workspace/lib/furniture-constants';

function blank() {
  const doc = emptyDocument(); doc.projectFloorPlan.activeFloorId = doc.projectFloorPlan.floors[0].id; return doc;
}
function room(floor_id: string): Extract<Operation, { op: 'add_room' }> {
  return { op: 'add_room', floor_id, ref: 'bedroom', label: 'Bedroom', x: 0, z: 0, width: 4, depth: 3 };
}

test('door swing and hinge changes survive saving and reloading', () => {
  const doc = blank(), floor_id = doc.projectFloorPlan.activeFloorId;
  const door = { op: 'add_opening', ref: 'entry', room_id: 'bedroom', floor_id, type: 'door',
    wall: 'north', position: 2, width: 1, height: 2.1, swing_direction: 'outward', flipped: true };
  const result = applyOperations(doc, operationsSchema.parse([room(floor_id), door]));
  const scene = projectFloorPlanToSceneJSON(result.document.projectFloorPlan, result.document.sceneConfig);
  expect(sceneJSONToFloorPlanState(scene).fp.openings[0]).toMatchObject({ swingDirection: 'outward', flipped: true });
  const edited = applyOperations(result.document, operationsSchema.parse([{ op: 'update_opening', floor_id,
    id: result.refs.entry, swing_direction: 'inward', flipped: false }]));
  expect(edited.document.projectFloorPlan.floors[0].state.openings[0]).toMatchObject({ swingDirection: 'inward', flipped: false });
  expect(() => applyOperations(doc, operationsSchema.parse([room(floor_id), { ...door, type: 'window' }]))).toThrow('Swing direction');
});

test('custom workspace assemblies derive geometry from their parts and survive the scene round trip', () => {
  const doc = blank(), floor_id = doc.projectFloorPlan.activeFloorId;
  const { document } = applyOperations(doc, [room(floor_id),
    { op: 'place_furniture', floor_id, ref: 'workbench', asset_id: 'custom_model', model_label: 'Lab Workbench', x: 2, z: 1.2, rotation: 0,
      model_parts: [{ shape: 'box', position: [0, .9, 0], size: [2.4, .2, .95] }] },
    { op: 'move_furniture', floor_id, id: 'workbench', height: 1.1 },
  ]);
  const canonical = parseDocument(JSON.parse(JSON.stringify(document)));
  const scene = projectFloorPlanToSceneJSON(canonical.projectFloorPlan, canonical.sceneConfig);
  const model = sceneJSONToFloorPlanState(scene).fp.furniture[0];
  expect(model.modelLabel).toBe('Lab Workbench');
  expect(model.modelParts).toHaveLength(1);
  expect(customFurnitureSize(model, 'custom_model')).toEqual([2.4, 1.1, .95]);
});

test('a café batch preserves branding, glazing, lighting, furniture dimensions, and outdoor objects through save and conversion', () => {
  const doc = blank(), floor_id = doc.projectFloorPlan.activeFloorId;
  const { document } = applyOperations(doc, [room(floor_id),
    { op: 'add_opening', floor_id, ref: 'window', room_id: 'bedroom', type: 'window', wall: 'south', position: 2,
      width: 2, height: 1.8, sill_height: 0.4 },
    { op: 'update_opening', floor_id, id: 'window', variant: 'window-storefront', glazing: 'frosted' },
    { op: 'place_furniture', floor_id, ref: 'counter', asset_id: 'cafe_counter', x: 2, z: 1.2, width: 2.6, rotation: 0 },
    { op: 'add_brand_sign', floor_id, ref: 'sign', room_id: 'bedroom', wall: 'north', position: 2,
      width: 2, height: 2, text: 'First & Pour', facing_inward: true },
    { op: 'set_brand_theme', floor_id, room_id: 'bedroom', primary: '#414A39', secondary: '#F8EFDF', accent: '#8E774F' },
    { op: 'add_light', floor_id, ref: 'pendant', type: 'ceiling_pendant', anchor: { kind: 'point', x: 2, z: 1.2 } },
    { op: 'place_outdoor', floor_id, ref: 'sidewalk', type: 'sidewalk', x: 2, z: 4, width: 6, depth: 2, rotation: 0 },
    { op: 'place_outdoor', floor_id, ref: 'umbrella', type: 'patio_umbrella', x: 2, z: 6, rotation: 0, color: '#414A39' },
  ]);
  const canonical = parseDocument(JSON.parse(JSON.stringify(document)));
  const scene = projectFloorPlanToSceneJSON(canonical.projectFloorPlan, canonical.sceneConfig);
  const reloaded = sceneJSONToFloorPlanState(scene);
  expect(reloaded.fp.openings[0]).toMatchObject({ variant: 'window-storefront', glazing: 'frosted' });
  expect(reloaded.fp.furniture[0]).toMatchObject({ targetWidth: 2, finishPalette: { upholstery: '#414A39' } });
  expect(reloaded.fp.wallDecor[0]).toMatchObject({ roomId: reloaded.fp.rooms[0].id, text: 'First & Pour' });
  expect(reloaded.sceneConfig.rooms[0].brandTheme?.accent).toBe('#8E774F');
  expect(reloaded.fp.lights[0].type).toBe('ceiling_pendant');
  expect(reloaded.fp.outdoorObjects).toMatchObject([{ type: 'sidewalk', width: 6 }, { type: 'patio_umbrella', color: '#414A39' }]);
  const svg = renderPreview(canonical, floor_id);
  expect(svg).toContain('First &amp; Pour');
  expect(svg).toContain('Sidewalk');
  expect(svg).toContain('Patio Umbrella');
});

test('a dependent room/opening/furniture batch produces editable canonical and derived state', () => {
  const source = blank(), floor = source.projectFloorPlan.floors[0];
  const result = applyOperations(source, [room(floor.id),
    { op: 'add_opening', floor_id: floor.id, ref: 'door', room_id: 'bedroom', type: 'door', wall: 'north', position: 1, width: 0.9, height: 2.1, sill_height: 0 },
    { op: 'place_furniture', floor_id: floor.id, ref: 'chair', asset_id: furnitureCatalog()[0].id, x: 2, z: 2, rotation: 0 },
  ]);
  const fp = result.document.projectFloorPlan.floors[0].state;
  expect(source.projectFloorPlan.floors[0].state.rooms).toHaveLength(0);
  expect(fp.openings[0].roomId).toBe(result.refs.bedroom);
  expect(fp.furniture).toHaveLength(1);
  const scene = projectFloorPlanToSceneJSON(result.document.projectFloorPlan, result.document.sceneConfig);
  expect(scene.rooms).toHaveLength(1);
  expect(scene.rooms[0].doors).toHaveLength(1);
});

test('invalid openings reject the entire batch without changing input', () => {
  const doc = blank(), id = doc.projectFloorPlan.floors[0].id;
  expect(() => applyOperations(doc, [room(id), { op: 'add_opening', floor_id: id, ref: 'bad', room_id: 'bedroom',
    type: 'window', wall: 'east', position: 2.9, width: 2, height: 2, sill_height: 1 }])).toThrow('invalid geometry');
  expect(doc.projectFloorPlan.floors[0].state.rooms).toHaveLength(0);
});

test('shrinking a room cannot strand an attached opening', () => {
  const doc = blank(), id = doc.projectFloorPlan.floors[0].id;
  const { document, refs } = applyOperations(doc, [room(id), { op: 'add_opening', floor_id: id, ref: 'door',
    room_id: 'bedroom', type: 'door', wall: 'north', position: 3, width: 1, height: 2, sill_height: 0 }]);
  expect(() => applyOperations(document, [{ op: 'update_room', floor_id: id, id: refs.bedroom, width: 2 }])).toThrow('invalid geometry');
});

test('dimension locks and dependent openings are respected', () => {
  const doc = blank(), id = doc.projectFloorPlan.floors[0].id;
  const { document, refs } = applyOperations(doc, [room(id)]);
  document.projectFloorPlan.floors[0].state.rooms[0].dimensionLock = { width: 4 };
  expect(() => applyOperations(document, [{ op: 'update_room', floor_id: id, id: refs.bedroom, width: 5 }])).toThrow('locked');
});

test('remove room rejects dangling references, and explicit removal order succeeds', () => {
  const doc = blank(), id = doc.projectFloorPlan.floors[0].id;
  const { document, refs } = applyOperations(doc, [room(id), { op: 'add_opening', floor_id: id, ref: 'door',
    room_id: 'bedroom', type: 'door', wall: 'north', position: 1, width: 1, height: 2, sill_height: 0 }]);
  expect(() => applyOperations(document, [{ op: 'remove_entity', floor_id: id, id: refs.bedroom, kind: 'room' }])).toThrow('openings');
  const next = applyOperations(document, [
    { op: 'remove_entity', floor_id: id, id: refs.door, kind: 'opening' },
    { op: 'remove_entity', floor_id: id, id: refs.bedroom, kind: 'room' },
  ]);
  expect(next.document.projectFloorPlan.floors[0].state.rooms).toHaveLength(0);
});

test('unknown assets and unauthorized premium materials are rejected', () => {
  const doc = blank(), id = doc.projectFloorPlan.floors[0].id;
  expect(() => applyOperations(doc, [{ op: 'place_furniture', floor_id: id, ref: 'x', asset_id: 'invented', x: 0, z: 0, rotation: 0 }])).toThrow('asset ID');
  expect(() => applyOperations(doc, [room(id), { op: 'set_room_material', floor_id: id, room_id: 'bedroom', domain: 'floor', material_id: 'wood-walnut' }])).toThrow('unavailable');
});

test('batch references can target newly added floors and do not resolve Object prototype keys', () => {
  const doc = blank();
  const result = applyOperations(doc, [{ op: 'add_floor', ref: 'upper', label: 'Upper', height: 3 }, room('upper')]);
  expect(result.document.projectFloorPlan.floors[1].elevation).toBe(2.7);
  expect(result.document.projectFloorPlan.floors[1].state.rooms).toHaveLength(1);
  expect(() => applyOperations(doc, [room('toString')])).toThrow('Floor not found');
});

test('negative dimensions, unknown fields, and oversized batches fail runtime validation', () => {
  const doc = blank(), id = doc.projectFloorPlan.floors[0].id;
  expect(() => applyOperations(doc, [{ ...room(id), width: -1 } as Operation])).toThrow();
  expect(() => applyOperations(doc, [{ ...room(id), arbitrary: 'value' } as unknown as Operation])).toThrow();
  expect(() => applyOperations(doc, Array.from({ length: 101 }, () => room(id)))).toThrow();
});

test('duplicate references are rejected', () => {
  const doc = blank(), id = doc.projectFloorPlan.floors[0].id;
  expect(() => applyOperations(doc, [room(id), room(id)])).toThrow('Duplicate batch reference');
});

test('SVG preview escapes text, includes openings, and binds to the requested floor', () => {
  const doc = blank(), id = doc.projectFloorPlan.floors[0].id;
  const { document } = applyOperations(doc, [{ ...room(id), label: '<script>alert(1)</script>' } as Operation]);
  const svg = renderPreview(document, id);
  expect(svg).toContain('&lt;script&gt;'); expect(svg).not.toContain('<script>');
  expect(() => renderPreview(document, 'absent')).toThrow('Floor not found');
});

test('overlapping legacy rooms report warnings rather than silently changing geometry', () => {
  const doc = blank(), id = doc.projectFloorPlan.floors[0].id;
  const { document } = applyOperations(doc, [room(id), { ...room(id), ref: 'other' }]);
  expect(validateDocument(document)).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'room_overlap', severity: 'warning' })]));
});

test('token schema requires read scope alongside write and bounds expiry', () => {
  expect(tokenInputSchema.safeParse({ name: 'test', scopes: ['projects:write'] }).success).toBe(false);
  expect(tokenInputSchema.safeParse({ name: 'test', scopes: ['projects:read'], expires_in_days: 91 }).success).toBe(false);
  expect(tokenInputSchema.parse({ name: 'test', scopes: ['projects:read'] }).expires_in_days).toBe(30);
});

test.each(['chair', 'sofa_dune'])('public dimensions match the rendered footprint for %s', (asset_id) => {
  const doc = blank(), floor_id = doc.projectFloorPlan.floors[0].id;
  const { document } = applyOperations(doc, [{ op: 'place_furniture', floor_id, ref: 'chair',
    asset_id, x: 0, z: 0, rotation: 90, width: 2, depth: 1, height: 0.8 }]);
  const item = document.projectFloorPlan.floors[0].state.furniture[0];
  expect(item.rotation).toBeCloseTo(Math.PI / 2);
  const footprint = getFurnitureFootprintFor(item);
  expect(footprint.w).toBeCloseTo(2);
  expect(footprint.d).toBeCloseTo(1);
  expect(parseDocument(document).projectFloorPlan.floors[0].state.furniture).toHaveLength(1);
});

test('saved document validation rejects untrusted numeric markup before preview serialization', () => {
  const doc = blank(), floor_id = doc.projectFloorPlan.floors[0].id;
  const { document } = applyOperations(doc, [room(floor_id)]);
  const corrupted = JSON.parse(JSON.stringify(document));
  corrupted.projectFloorPlan.floors[0].state.rooms[0].x = '0" onload="alert(1)';
  expect(() => parseDocument(corrupted)).toThrow('unsupported or invalid');
});

test.each(['wall_tube', 'wall_globe'] as const)('%s preserves its wall mount and power through scene serialization', type => {
  const source = blank(), floor_id = source.projectFloorPlan.activeFloorId;
  const { document, refs } = applyOperations(source, [room(floor_id), {
    op: 'add_light', floor_id, ref: 'fixture', type, height: 1.8, enabled: false,
    anchor: { kind: 'room_wall', room_id: 'bedroom', wall: 'north', position: 2 },
  }]);
  const persisted = parseDocument(JSON.parse(JSON.stringify(document)));
  const floor = persisted.projectFloorPlan.floors[0];
  const scene = projectFloorPlanToSceneJSON(persisted.projectFloorPlan, persisted.sceneConfig);
  expect(floor.state.lights).toContainEqual(expect.objectContaining({
    type, roomId: refs.bedroom, wall: 'north', position: 2, heightOffset: 1.8, enabled: false,
  }));
  expect(sceneJSONToFloorPlanState(scene).fp.lights).toContainEqual(expect.objectContaining({ type, enabled: false }));
});
