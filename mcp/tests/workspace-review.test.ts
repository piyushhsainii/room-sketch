import { applyOperations, emptyDocument } from '../document';
import { payloadHash } from '../payload-hash';
import { renderPreview } from '../preview';
import { stageDesignPreview } from '../stage-preview';
import { reviewWorkspace, autoRepairWorkspace } from '../workspace-review';
import { getStairConnections, withStairOpenings } from '@/components/workspace/lib/stair-connections';
import { parseDocument } from '../document-schema';
import { inspectRequirements } from '../design-requirements';

function estate(angle = 0) {
  const source = emptyDocument();
  const floor_id = source.projectFloorPlan.activeFloorId;
  const { document, refs } = applyOperations(source, [
    { op: 'add_room', floor_id, ref: 'foyer', label: 'Foyer', x: 0, z: 0, width: 4, depth: 4 },
    { op: 'place_outdoor', floor_id, ref: 'lawn', type: 'landscape_tile', x: 4, z: 4, width: 4, depth: 4, rotation: angle },
    { op: 'add_floor', ref: 'upper', label: 'Upper floor', height: 2.7 },
    { op: 'add_room', floor_id: 'upper', ref: 'landing', label: 'Landing', x: 0, z: 0, width: 4, depth: 4 },
  ]);
  return { project: { name: 'Estate', document }, floor_id, refs };
}

test('door repairs are explicit, preserve the design and clear the review finding', () => {
  const { project, floor_id, refs } = estate();
  const { document } = applyOperations(project.document, [{ op: 'add_opening', floor_id, room_id: refs.foyer,
    ref: 'door', type: 'door', variant: 'door-pocket', wall: 'south', position: 2, width: .9, height: 2.1, sill_height: 0 }]);
  const before = structuredClone(document);
  const finding = reviewWorkspace(document).findings.find(f => f.code === 'door_state_unset')!;
  expect(finding.repair).toMatchObject({ op: 'update_opening', is_open: false, open_amount: 0 });
  const staged = stageDesignPreview({ name: project.name, document }, [finding.repair!], true);
  expect(staged.completion).toBeUndefined();
  expect(reviewWorkspace(staged.preview.document).findings.some(f => f.code === 'door_state_unset')).toBe(false);
  expect(document).toEqual(before);
  const repaired = structuredClone(document);
  expect(autoRepairWorkspace(repaired)).toContain('Repaired door state unset.');
  expect(repaired.projectFloorPlan.floors[0].state.openings).toEqual(staged.preview.document.projectFloorPlan.floors[0].state.openings);
});

test('review identifies unconnected floors and measures a repairable lawn overlap', () => {
  const { project, floor_id, refs } = estate();
  const review = reviewWorkspace(project.document);
  expect(review.status).toBe('blocked');
  expect(review.findings).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: 'missing_floor_connection', floor_id: refs.upper }),
    expect.objectContaining({ code: 'outdoor_surface_in_room', overlap_m2: 4,
      repair: { op: 'repair_outdoor_surface', floor_id, id: refs.lawn } }),
  ]));
  const operation = review.findings.find(item => item.code === 'outdoor_surface_in_room')!.repair!;
  const stage = () => stageDesignPreview(project, [operation], true).preview.document;
  const repaired = stage();
  expect(payloadHash(repaired)).toBe(payloadHash(stage()));
  expect(reviewWorkspace(repaired).findings.some(item => item.code === 'outdoor_surface_in_room')).toBe(false);
  const objects = repaired.projectFloorPlan.floors[0].state.outdoorObjects;
  expect(objects.some(item => item.id === refs.lawn)).toBe(true);
  expect(objects.reduce((area, item) => area + item.width! * item.depth!, 0)).toBe(12);
  expect(project.document.projectFloorPlan.floors[0].state.outdoorObjects).toHaveLength(1);
  expect(repaired.sceneConfig).toEqual(project.document.sceneConfig);
});

test('diagonal landscaping uses the same yaw in preview and room overlap checks', () => {
  const { project, floor_id } = estate(45);
  const fp = project.document.projectFloorPlan.floors[0].state;
  Object.assign(fp.rooms[0], { x: 5, z: 1, width: 1, depth: 1 });
  Object.assign(fp.outdoorObjects[0], { x: 4, z: 3, width: 6, depth: 1 });
  const overlap = () => reviewWorkspace(project.document, { floor: floor_id }).findings
    .find(item => item.code === 'outdoor_surface_in_room');
  expect(overlap()?.overlap_m2).toBeCloseTo(.91);
  expect(renderPreview(project.document, floor_id)).toContain('translate(4 3) rotate(-45)');
  fp.outdoorObjects[0].rotation *= -1;
  expect(overlap()).toBeUndefined();
});

test('review measures rotated overlaps and leaves unsupported repairs for manual review', () => {
  const { project, floor_id, refs } = estate(45);
  const finding = reviewWorkspace(project.document, { floor: floor_id }).findings
    .find(item => item.code === 'outdoor_surface_in_room');
  expect(finding?.overlap_m2).toBe(4);
  expect(finding?.repair).toBeUndefined();
  expect(() => applyOperations(project.document, [{ op: 'repair_outdoor_surface', floor_id, id: refs.lawn }]))
    .toThrow('cannot be safely split');
});

test('add_stair creates a persisted destination connection and derived slab opening', () => {
  const { project, floor_id, refs } = estate();
  const operation = { op: 'add_stair', floor_id, ref: 'steps', destination_floor_id: refs.upper,
    x: 1, z: .35, width: 1, depth: 3.3, rotation: 0 } as const;
  const result = stageDesignPreview(project, [operation], true).preview;
  const document = parseDocument(JSON.parse(JSON.stringify(result.document)));
  const [lower, upper] = document.projectFloorPlan.floors;
  const connections = getStairConnections([lower, upper]);
  expect(connections[0].stair).toMatchObject({ id: result.refs.steps, rise: 2.7, steps: 15, autoCutout: true, openingOffset: 0 });
  expect(withStairOpenings(upper.state, connections, upper.id).closedShapes).toEqual([
    expect.objectContaining({ cutout: { enabled: true } }),
  ]);
  expect(reviewWorkspace(document).findings.some(item => item.code === 'missing_floor_connection')).toBe(false);
  expect(() => applyOperations(project.document, [{ ...operation, depth: 2 }])).toThrow('tread depth');
});

test('new sofas use overall model height and old short targets get an explicit suggestion', () => {
  const { project, floor_id } = estate();
  const { document, refs } = applyOperations(project.document, [
    { op: 'place_furniture', floor_id, ref: 'new', asset_id: 'sofa', x: 2, z: 1, rotation: 0 },
    { op: 'place_furniture', floor_id, ref: 'legacy', asset_id: 'sofa_l', x: 2, z: 3, rotation: 0, height: .4 },
  ]);
  expect(document.projectFloorPlan.floors[0].state.furniture[0].targetHeight).toBe(.85);
  expect(reviewWorkspace(document).findings.filter(item => item.code === 'compressed_sofa'))
    .toEqual([expect.objectContaining({ repair: { op: 'move_furniture', floor_id, id: refs.legacy, height: .85 } })]);
});

test('opt-in draft repair preserves the source and replays deterministically', () => {
  const { project, floor_id } = estate();
  const operation = { op: 'add_room', floor_id, ref: 'side-room', label: 'Side Room', x: 8, z: 0, width: 4, depth: 4 } as const;
  const stage = () => stageDesignPreview(project, [operation], true, { autoRepair: true });
  const result = stage();
  expect(result.repairs).toHaveLength(1);
  expect(payloadHash(result.preview.document)).toBe(payloadHash(stage().preview.document));
  expect(reviewWorkspace(result.preview.document).findings.some(item => item.code === 'outdoor_surface_in_room')).toBe(false);
  expect(project.document.projectFloorPlan.floors[0].state.outdoorObjects).toHaveLength(1);
});

test('wall art is verified in the room where it is mounted', () => {
  const { project, floor_id, refs } = estate();
  const result = applyOperations(project.document, [{ op: 'add_wall_art', floor_id, room_id: refs.foyer, ref: 'art',
    wall: 'north', position: 2, width: .9, height: 1.5 }]);
  expect(inspectRequirements(result.document, undefined, [{ item: 'wall art', room_id: refs.foyer }]))
    .toEqual([expect.objectContaining({ status: 'placed', evidence: [result.refs.art] })]);
  expect(inspectRequirements(result.document, undefined, [{ item: 'wall art', room_id: refs.landing }]))
    .toEqual([expect.objectContaining({ status: 'unsupported' })]);
});
