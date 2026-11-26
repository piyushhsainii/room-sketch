import { applyOperations, emptyDocument, summarize } from '../document';
import { combineRevisionSummaries, rebaseOverlap } from '../revisions';
import type { RevisionSummary } from '@/lib/workspace/revision-types';

test('relative moves and expected values prevent overwriting changed furniture', () => {
  const document = emptyDocument();
  const floor_id = document.projectFloorPlan.floors[0].id;
  const placed = applyOperations(document, [{ op: 'place_furniture', floor_id, ref: 'seat', asset_id: 'sofa', x: 2, z: 3, rotation: 0 }]);
  const id = placed.refs.seat;
  const original = summarize(placed.document).floors[0].furniture[0];
  const result = applyOperations(placed.document, [{ op: 'move_furniture', floor_id, id, delta_x: 0.5, delta_z: -1,
    expected_position: { x: 2, z: 3 }, if_unmoved: true, expected_hash: original.entity_hash }]);
  expect(result.document.projectFloorPlan.floors[0].state.furniture[0]).toMatchObject({ x: 2.5, z: 2 });
  expect(() => applyOperations(result.document, [{ op: 'move_furniture', floor_id, id, x: 1, expected_position: { x: 2, z: 3 } }]))
    .toThrow(expect.objectContaining({ code: 'entity_changed', details: expect.objectContaining({ current: { x: 2.5, z: 2 } }) }));
  expect(() => applyOperations(result.document, [{ op: 'remove_entity', kind: 'furniture', floor_id, id, expected_hash: original.entity_hash }]))
    .toThrow(expect.objectContaining({ code: 'entity_changed' }));
});

test('rebase rejects overlapping IDs, shared geometry, and truncated history', () => {
  const operation = { op: 'move_furniture' as const, floor_id: 'floor', id: 'chair', delta_x: 1 };
  const summary: RevisionSummary = { entities: [{ floor_id: 'floor', kind: 'furniture', id: 'desk', action: 'modified' }],
    counts: { added: 0, modified: 1, removed: 0 }, more: false };
  expect(rebaseOverlap([operation], summary)).toEqual([]);
  expect(rebaseOverlap([{ ...operation, id: 'desk' }], summary)).toEqual(['desk']);
  expect(rebaseOverlap([operation], { ...summary, entities: [{ ...summary.entities[0], kind: 'rooms' }] })).toEqual(['desk']);
  expect(rebaseOverlap([operation], combineRevisionSummaries(Array.from({ length: 101 }, () => summary)))).toBeNull();
});
