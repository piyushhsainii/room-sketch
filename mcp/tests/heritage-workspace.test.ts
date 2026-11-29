import { applyOperations, emptyDocument, summarize } from '../document';
import { parseWorkspaceBuild, stageWorkspaceBuild } from '../workspace-build';
import type { Operation } from '../schemas';

test('masonry fortress draft keeps a practical hall and a tall arch below its wall crest', () => {
  const document = emptyDocument();
  const build = parseWorkspaceBuild(JSON.stringify({ batches: [[
    { op: 'add_room', floor_id: 'ground', ref: 'hall', label: 'Great Hall', x: 0, z: 0, width: 12, depth: 12, wall_thickness: .55 },
    { op: 'add_room', floor_id: 'ground', ref: 'entry', label: 'Entrance Hall', x: 0, z: 12, width: 12, depth: 5, wall_thickness: .55 },
    { op: 'add_opening', floor_id: 'ground', ref: 'hall-entry', room_id: 'hall', type: 'opening', variant: 'opening-archway',
      wall: 'south', position: 6, width: 2.8, height: 2.4, arch_rise: .55 },
    { op: 'add_opening', floor_id: 'ground', ref: 'entry-hall', room_id: 'entry', type: 'opening', variant: 'opening-archway',
      wall: 'north', position: 6, width: 2.8, height: 2.4, arch_rise: .55 },
    { op: 'add_wall', floor_id: 'ground', ref: 'rampart', start: { x: -10, z: 24 }, end: { x: 22, z: 24 },
      height: 5.2, wall_thickness: 1.1, material_id: 'stone-weathered-masonry' },
    { op: 'add_wall_opening', floor_id: 'ground', ref: 'gate', wall_id: 'rampart', type: 'opening',
      variant: 'opening-archway', position: 16, width: 4.8, height: 4.2, arch_rise: 1.2 },
    { op: 'add_floor', ref: 'upper', label: 'Upper Gallery' },
  ], [
    { op: 'add_room', floor_id: 'upper', ref: 'gallery', label: 'Upper Gallery', x: 0, z: 0, width: 12, depth: 12 },
    { op: 'set_room_material', floor_id: 'ground', room_id: 'hall', domain: 'floor', material_id: 'marble-travertine-010' },
    { op: 'set_room_material', floor_id: 'ground', room_id: 'hall', domain: 'exterior', material_id: 'stone-weathered-masonry' },
    { op: 'add_stair', floor_id: 'ground', destination_floor_id: 'upper', ref: 'stair',
      x: 1.2, z: 2, width: 2.4, depth: 4.2, material_id: 'marble-014-honed' },
  ]], requested_routes: [{ label: 'Entrance to Great Hall', floor_id: 'ground',
    from: { x: 6, z: 14 }, to: { x: 6, z: 3 }, clearance: 1.2 }], requested_requirements: [
    { item: 'honed white marble', room_id: 'hall' }, { item: 'arched gateway', floor_id: 'ground' },
  ] }));
  const staged = stageWorkspaceBuild({ document, name: 'Historic Gatehouse' }, build, true);
  expect(staged.ready).toBe(true);
  expect(document.projectFloorPlan.floors).toHaveLength(1);
  const [floor] = staged.document.projectFloorPlan.floors;
  expect(staged.routes).toMatchObject([{ label: 'Entrance to Great Hall', connected: true, clearance: 1.2 }]);
  const badRoute = { ...build, requested_routes: [{ label: 'Outside slab', floor_id: 'ground',
    from: { x: 6, z: 20 }, to: { x: 6, z: 3 }, clearance: 1.2 }] };
  expect(stageWorkspaceBuild({ document, name: 'Historic Gatehouse' }, badRoute, true))
    .toMatchObject({ ready: false, routes: [{ connected: false, reason: 'endpoint_blocked' }] });
  expect(floor.state.lineSegments).toEqual([expect.objectContaining({ thickness: 1.1, height: 5.2 })]);
  expect(floor.state.openings.find(opening => opening.id === staged.refs.gate))
    .toMatchObject({ type: 'opening', width: 4.8, height: 4.2, archRise: 1.2 });
  expect(summarize(staged.document).floors[0].stairs).toMatchObject([{ material_id: 'marble-014-honed' }]);
  const update = { op: 'update_wall', floor_id: floor.id, id: staged.refs.rampart, height: 3 } satisfies Operation;
  expect(() => applyOperations(staged.document, [update], true)).toThrow('must fit within its host wall');
});

test.each(['stairs-straight', 'stairs-l', 'stairs-u', 'stairs-spiral', 'stairs-ramp'] as const)(
  'existing %s receives a verified tread finish while preserving its geometry', type => {
    const document = emptyDocument();
    const [floor] = document.projectFloorPlan.floors;
    floor.state.stairs.push({ id: 'stair', type, x: 2, z: 3, width: 2.4, depth: 4, rotation: Math.PI / 2 });
    const existing = summarize(document).floors[0].stairs[0];
    const op = { op: 'update_stair', floor_id: floor.id, id: 'stair', expected_hash: existing.entity_hash,
      material_id: 'marble-014-honed' } satisfies Operation;
    const edited = applyOperations(document, [op], true).document;
    expect(summarize(edited).floors[0].stairs[0])
      .toMatchObject({ type, width: 2.4, depth: 4, rotation: 90, material_id: 'marble-014-honed' });
    expect(floor.state.stairs[0].materialId).toBeUndefined();
    expect(() => applyOperations(document, [{ ...op, material_id: 'stone-weathered-masonry' }], true)).toThrow('unavailable for stairs');
  },
);
