import { getCatalogItem, searchCatalog } from '../catalog-search';
import { decomposeRequest, inspectRequirements } from '../design-requirements';
import { applyOperations, emptyDocument } from '../document';

const aliases: [string, string][] = [
  ['settee', 'sofa'], ['couch', 'sofa'], ['corner couch', 'sofa_l'], ['recliner', 'lounge_recliner'],
  ['writing desk', 'desk'], ['office chair', 'desk_chair'], ['book shelf', 'bookcase'], ['full bed', 'bed_double'],
  ['range', 'kitchen_stove'], ['counter stool', 'stool_bar'], ['coffee counter', 'cafe_counter'], ['coffee machine', 'cafe_espresso'],
  ['booth seating', 'cafe_banquette'], ['gaming system', 'gaming_console'], ['gaming rig', 'gaming_pc'], ['pc tower', 'gaming_pc'],
  ['twin screens', 'gaming_monitor_dual'], ['ultrawide monitor', 'gaming_monitor_ultrawide'], ['gamer desk', 'gaming_desk'],
  ['corner gaming desk', 'gaming_desk_l'], ['TV stand', 'gaming_media_wall'], ['sound bar', 'gaming_soundbar'],
  ['headset stand', 'gaming_headphones'], ['beanbag', 'gaming_bean_bag'], ['sound panels', 'gaming_acoustic_panels'],
  ['led wall sign', 'gaming_neon_sign'], ['picture frame', 'gaming_poster'], ['wire tray', 'gaming_cable_tray'],
  ['leather rug', 'gaming_rug_rect'], ['circular rug', 'gaming_rug_round'], ['white textured tiles', 'tiles-038-wide'],
  ['under shelf lighting', 'shelf_strip'], ['hanging light', 'ceiling_pendant'], ['bistro set', 'patio_set'], ['parasol', 'patio_umbrella'],
];

test.each(aliases)('finds %s as %s', (query, id) => {
  const result = searchCatalog({ query, limit: 10 }, true);
  expect(result.entries).toEqual(expect.arrayContaining([expect.objectContaining({ id, match_reason: 'alias' })]));
});

test('ranks close spelling and returns alternatives when none matches', () => {
  expect(searchCatalog({ query: 'setttee', limit: 5 }, false).entries[0]).toMatchObject({ id: 'sofa', match_reason: 'close spelling' });
  const result = searchCatalog({ query: 'hoverboard', kind: 'furniture', limit: 5 }, false);
  expect(result.entries).toHaveLength(0);
  expect(result.alternatives).toHaveLength(3);
  expect(result.hint).toMatch(/ask the user/);
});

test('applies room, style and size filters and rejects a cursor for a different search', () => {
  const criteria = { query: '', kind: 'furniture' as const, filters: { room_type: 'Gaming Room', style: 'Cyberpunk', max_size: { h: .6 } }, limit: 2 };
  const first = searchCatalog(criteria, true);
  expect(first.entries).toHaveLength(2);
  expect(first.next_cursor).toBeTruthy();
  const second = searchCatalog({ ...criteria, cursor: first.next_cursor! }, true);
  expect(second.entries).toHaveLength(2);
  expect(first.entries.map(item => item.id)).not.toEqual(second.entries.map(item => item.id));
  expect(() => searchCatalog({ ...criteria, query: 'desk', cursor: first.next_cursor! }, true)).toThrow('same catalog search');
});

test('returns metadata and respects plan and surface domains for both lists and ID lookup', () => {
  expect(getCatalogItem('gaming_rug_rect', 'furniture', false)).toMatchObject({ status: 'builtin', placement_rules: ['floor_layer'], default_materials: { surface: 'rug-fabric' } });
  expect(getCatalogItem('wood-walnut', 'materials', false)).toBeUndefined();
  expect(getCatalogItem('wood-walnut', 'materials', true)).toMatchObject({ texture_repeat_scale: 1 });
  const list = searchCatalog({ kind: 'materials', domain: 'furniture', query: '', limit: 50 }, false);
  expect(list.entries.length).toBeGreaterThan(0);
  expect(list.entries.every(item => item.surface_domains?.includes('furniture'))).toBe(true);
  const ceiling = searchCatalog({ kind: 'materials', domain: 'ceiling', query: '', limit: 50 }, false);
  expect(ceiling.entries).toContainEqual(expect.objectContaining({ id: 'paint', ceiling_color: '#FFFFFF' }));
  expect(ceiling.entries.every(item => item.ceiling_color)).toBe(true);
});

test('keeps every gaming requirement and records placements and finishes with evidence', () => {
  const request = 'RGB lighting, gaming system, leather rug, white textured tiles';
  const source = emptyDocument();
  expect(inspectRequirements(source, request).map(({ item, status }) => [item, status])).toEqual([
    ['RGB lighting', 'unsupported'], ['gaming system', 'unsupported'], ['leather rug', 'unsupported'], ['white textured tiles', 'unsupported'],
  ]);
  const floor_id = source.projectFloorPlan.activeFloorId;
  const { document, refs } = applyOperations(source, [
    { op: 'add_room', floor_id, ref: 'room', label: 'Gaming Room', x: 0, z: 0, width: 5, depth: 5 },
    { op: 'place_furniture', floor_id, ref: 'system', asset_id: 'gaming_console', x: 1, z: 1, rotation: 0 },
    { op: 'place_furniture', floor_id, ref: 'rug', asset_id: 'gaming_rug_rect', x: 2.5, z: 3, rotation: 0, rug_finish: 'rug-leather' },
    { op: 'add_light', floor_id, ref: 'strip', type: 'shelf_strip', anchor: { kind: 'room_wall', room_id: 'room', wall: 'north', position: 2.5 }, color: '#A855F7' },
    { op: 'set_room_material', floor_id, room_id: 'room', domain: 'floor', material_id: 'tiles-038-wide' },
  ]);
  expect(inspectRequirements(document, request).map(({ status, evidence }) => [status, evidence])).toEqual([
    ['placed', [refs.strip]], ['placed', [refs.system]], ['placed', [refs.rug]], ['placed', [refs.room]],
  ]);
  expect(inspectRequirements(document, 'fabric rug')).toEqual([expect.objectContaining({ status: 'approximated', evidence: [refs.rug] })]);
  expect(inspectRequirements(document, 'sofa')).toEqual([expect.objectContaining({ status: 'unsupported', catalog_ids: ['sofa'] })]);
});

test('protects conjunctions in catalog names and gives evidence for general catalog aliases', () => {
  const source = emptyDocument();
  const floor_id = source.projectFloorPlan.activeFloorId;
  const { document, refs } = applyOperations(source, [
    { op: 'place_furniture', floor_id, ref: 'sofa', asset_id: 'sofa', x: 1, z: 1, rotation: 0 },
    { op: 'place_furniture', floor_id, ref: 'tv', asset_id: 'gaming_media_wall', x: 2, z: 2, rotation: 0 },
  ]);
  expect(decomposeRequest('TV and media wall')).toEqual(['TV', 'media wall']);
  expect(inspectRequirements(document, 'TV and media wall and settee')).toEqual([
    expect.objectContaining({ item: 'TV and media wall', status: 'placed', evidence: [refs.tv] }),
    expect.objectContaining({ item: 'settee', status: 'placed', evidence: [refs.sofa] }),
  ]);
});

test('requires a smaller batch when the parsed requirements exceed the response limit', () => {
  const request = Array.from({ length: 101 }, (_, index) => `requirement ${index}`).join(', ');
  expect(() => inspectRequirements(emptyDocument(), request)).toThrow('at most 100 distinct requirements');
});
