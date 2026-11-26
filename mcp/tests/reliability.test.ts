import { signPreview, verifyPreview } from '../preview-receipt';
import { getScene } from '../scene-inspection';
import { emptyDocument, applyOperations } from '../document';
import { guardLayout } from '../layout-guard';
import { inspectRequirements } from '../design-requirements';
import { toolResult } from '../tool-response';

test('preview receipts reject changed proposals, tampering and expiry', () => {
  process.env.MCP_PREVIEW_SIGNING_KEY = 'reliability-test-key';
  const binding = { actor: 'owner', operations: [{ op: 'remove_entity', id: 'chair' }] };
  const receipt = signPreview(binding, 1000);
  expect(() => verifyPreview(receipt, binding, 2000)).not.toThrow();
  expect(() => verifyPreview(receipt, { ...binding, actor: 'other' }, 2000)).toThrow();
  expect(() => verifyPreview(receipt + 'x', binding, 2000)).toThrow();
  expect(() => verifyPreview(receipt, binding, 1_000_000)).toThrow();
});

test('scene continuations reject revision and filter changes', () => {
  const document = emptyDocument();
  const floor = document.projectFloorPlan.floors[0];
  floor.state.rooms.push({ id: 'a', label: 'A', x: 0, z: 0, width: 4, depth: 4 },
    { id: 'b', label: 'B', x: 4, z: 0, width: 4, depth: 4 });
  const first = getScene(document, { fields: ['rooms'], limit: 1 });
  expect(getScene(document, { fields: ['rooms'], cursor: first.next_cursor! }).entities[0].id).toBe('b');
  expect(() => getScene(document, { fields: ['furniture'], cursor: first.next_cursor! })).toThrow();
  document.revision = 'changed';
  expect(() => getScene(document, { fields: ['rooms'], cursor: first.next_cursor! })).toThrow();
});

test('scoped requirements enforce counts and exclusions within the target room', () => {
  const document = emptyDocument();
  const floor_id = document.projectFloorPlan.activeFloorId;
  const result = applyOperations(document, [
    { op: 'add_room', floor_id, ref: 'room', label: 'Gaming', x: 0, z: 0, width: 6, depth: 6 },
    { op: 'place_furniture', floor_id, ref: 'pc', asset_id: 'gaming_pc', x: 2, z: 2, rotation: 0 },
  ]);
  const room_id = result.refs.room;
  expect(inspectRequirements(result.document, undefined, [{ item: 'gaming pc', room_id, quantity: 2 }])[0].status).toBe('unsupported');
  expect(inspectRequirements(result.document, undefined, [{ item: 'gaming pc', room_id, excluded: true }])[0].status).toBe('unsupported');
  expect(() => inspectRequirements(result.document, undefined, [{ item: 'gaming pc', room_id: 'missing' }])).toThrow();
});

test('layout guard allows existing issues and rejects introduced furniture collisions', () => {
  const before = emptyDocument();
  const floor_id = before.projectFloorPlan.activeFloorId;
  const after = applyOperations(before, [
    { op: 'add_room', floor_id, ref: 'room', label: 'Room', x: 0, z: 0, width: 6, depth: 6 },
    { op: 'place_furniture', floor_id, ref: 'a', asset_id: 'gaming_pc', x: 2, z: 2, rotation: 0 },
    { op: 'place_furniture', floor_id, ref: 'b', asset_id: 'gaming_pc', x: 2, z: 2, rotation: 0 },
  ]).document;
  expect(() => guardLayout(before, after)).toThrow();
  expect(() => guardLayout(after, structuredClone(after))).not.toThrow();
});

test('oversized results fail explicitly instead of reporting empty collections', () => {
  expect(() => toolResult({ floors: [{ content: 'x'.repeat(400_000) }] })).toThrow('Result exceeds');
});
