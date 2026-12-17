import { readFileSync } from 'node:fs';
import { getAssetCatalog } from '@/lib/assets/catalog';
import { projectFloorPlanToSceneJSON, sceneJSONToFloorPlanState } from '@/lib/workspace/floorPlanConvertor';
import compact from '@/components/workspace/lib/compact.json';
import { getFurnitureFootprintFor, type FurnitureType } from '@/components/workspace/lib/furniture-constants';
import { FURNITURE_CATALOG, FURNITURE_MODELS } from '@/components/workspace/mesh/furniture-model-registry';
import { applyOperations, emptyDocument } from '../document';
import { checkLayout, furniture } from '../scene-inspection';
import { getCatalogItem, searchCatalog } from '../catalog-search';
import type { Operation } from '../schemas';

test('the production library and both pickers expose the same compact models and original vanity', () => {
  const old = process.env.HIDE_LEGACY_FURNITURE;
  process.env.HIDE_LEGACY_FURNITURE = 'true';
  try {
    const gallery = getAssetCatalog();
    const vanity = gallery.filter(a => a.id === 'furniture:commode');
    expect(vanity).toHaveLength(1);
    expect(vanity[0]).toMatchObject({ name: 'Bathroom Vanity', category: 'Furniture-bathroom' });
    expect(vanity[0].aliases).toContain('basin');
    for (const query of ['vanity', 'basin']) {
      const results = searchCatalog({ kind: 'furniture', query, filters: { category: 'bathroom' }, limit: 5 }, true);
      expect(results.entries.map(entry => entry.id)).toContain('commode');
    }
    for (const [id, entry] of Object.entries(compact)) {
      const model = FURNITURE_MODELS[id]!;
      expect(FURNITURE_CATALOG.filter(item => item.type === id)).toHaveLength(1);
      expect(gallery.filter(a => a.id === 'furniture:' + id)).toEqual([expect.objectContaining({
        name: entry.label, modelUrl: model.url, image: model.previewUrl,
      })]);
      expect(getCatalogItem(id, 'furniture', true)).toMatchObject({
        dimensions: { w: entry.width, d: entry.depth, h: entry.height },
        placement_rules: [entry.lift ? 'against_wall' : 'floor'],
      });
      expect(getFurnitureFootprintFor({ type: id as FurnitureType })).toEqual({ w: entry.width, d: entry.depth });
    }
  } finally {
    if (old === undefined) delete process.env.HIDE_LEGACY_FURNITURE;
    else process.env.HIDE_LEGACY_FURNITURE = old;
  }
});

test.each(Object.entries(compact))('%s exports a lightweight centred GLB and preserves mounting height on reload', (id, entry) => {
  const file = readFileSync('public' + FURNITURE_MODELS[id]!.url);
  expect(file.toString('ascii', 0, 4)).toBe('glTF');
  expect(file.length).toBeLessThan(320_000);
  const gltf = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
  const bounds = gltf.meshes[0].primitives.map((p: { attributes: { POSITION: number } }) =>
    gltf.accessors[p.attributes.POSITION]) as { min: number[]; max: number[] }[];
  for (const [axis, size] of [entry.width, entry.height, entry.depth].entries()) {
    const lo = Math.min(...bounds.map(b => b.min[axis]));
    const hi = Math.max(...bounds.map(b => b.max[axis]));
    expect(hi - lo).toBeCloseTo(size, 3);
    expect(lo).toBeCloseTo(axis === 1 ? 0 : -size / 2, 3);
  }
  const source = emptyDocument();
  const floor_id = source.projectFloorPlan.floors[0].id;
  const { document } = applyOperations(source, [
    { op: 'place_furniture', floor_id, ref: 'item', asset_id: id, x: 2, z: 1, rotation: 0 },
  ]);
  const scene = projectFloorPlanToSceneJSON(document.projectFloorPlan, document.sceneConfig);
  expect(sceneJSONToFloorPlanState(scene).fp.furniture[0]).toMatchObject({ type: id, heightOffset: entry.lift });
});

test('8 × 10 ft kitchen fits both returns, appliances, entry and a 90 cm working aisle', () => {
  const source = emptyDocument();
  const floor_id = source.projectFloorPlan.floors[0].id;
  const width = 10 * .3048, depth = 8 * .3048;
  // Southwest corner, 90 mm partitions plus 10 mm rear gap; 2 mm seams between modules.
  let slot = 0;
  const place = (asset_id: string, x: number, z: number, rotation = 0, height?: number): Operation =>
    ({ op: 'place_furniture', floor_id, ref: String(++slot), asset_id, x, z, rotation, height });
  const { document } = applyOperations(source, [
    { op: 'add_room', floor_id, ref: 'kitchen', label: 'Kitchen', x: 0, z: 0, width, depth, wall_thickness: .09 },
    { op: 'add_opening', floor_id, ref: 'entry', room_id: 'kitchen', type: 'opening', wall: 'north',
      position: 1.27, width: .90, height: 2.1, sill_height: 0 },
    place('compact_base_corner', .55, depth - .55),
    place('compact_upper_corner', .42, depth - .42),
    place('compact_drawer_base', 1.227, depth - .40),
    place('kitchen_sink', 1.754, depth - .40, 0, 1.192),
    place('compact_filler_panel', 2.081, depth - .40),
    place('kitchen_fridge', 2.505, depth - .45),
    place('compact_drawer_base', .40, depth - 1.227, 90),
    place('kitchen_stove', .40, depth - 1.754, 90, .958),
    place('compact_pullout_pantry', 2.075, .4, 180),
    place('compact_appliance_tower', 2.552, .4, 180),
    place('compact_end_panel', 2.8665, .4, 180),
  ]);
  expect(checkLayout(document, { rules: ['collisions', 'floating', 'wall_intersection',
    'out_of_bounds', 'walkway', 'door_swing'] }).issues).toEqual([]);
  const pieces = furniture(document.projectFloorPlan.floors[0].state);
  const box = (id: string) => pieces.find(i => i.type === id)!.box;
  const fridge = box('kitchen_fridge'), sink = box('kitchen_sink'), stove = box('kitchen_stove');
  const oven = box('compact_appliance_tower'), pantry = box('compact_pullout_pantry');
  expect(fridge.cz - fridge.hd - (oven.cz + oven.hd)).toBeGreaterThan(.90);
  expect(sink.cz - sink.hd - (pantry.cz + pantry.hd)).toBeGreaterThan(.90);
  expect(pantry.cx - pantry.hw - (stove.cx + stove.hd)).toBeGreaterThan(.90);
  const corner = box('compact_base_corner');
  const returns = pieces.filter(i => i.type === 'compact_drawer_base');
  expect(returns[0].box.cx - returns[0].box.hw - (corner.cx + corner.hw)).toBeCloseTo(.002);
  expect(corner.cz - corner.hd - (returns[1].box.cz + returns[1].box.hw)).toBeCloseTo(.002);
});
