import { applyOperations, emptyDocument } from '../document';
import { payloadHash } from '../payload-hash';
import { stageDesignPreview } from '../stage-preview';
import { reviewWorkspace } from '../workspace-review';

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

test('review measures rotated overlaps and leaves unsupported repairs for manual review', () => {
  const { project, floor_id, refs } = estate(45);
  const finding = reviewWorkspace(project.document, { floor: floor_id }).findings
    .find(item => item.code === 'outdoor_surface_in_room');
  expect(finding?.overlap_m2).toBe(4);
  expect(finding?.repair).toBeUndefined();
  expect(() => applyOperations(project.document, [{ op: 'repair_outdoor_surface', floor_id, id: refs.lawn }]))
    .toThrow('cannot be safely split');
});
