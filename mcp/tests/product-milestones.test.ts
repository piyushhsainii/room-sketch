import { emptyDocument, applyOperations, validateDocument, summarize } from '../document';
import { stageDesignPreview } from '../stage-preview';
import { checkRoute } from '../routes';
import { parseDocument } from '../document-schema';
import { renderPreview } from '../preview';
import { getScene } from '../scene-inspection';
import { compareSnapshots } from '../../lib/workspace/compare-snapshots';
import { inspectRequirements } from '../design-requirements';

const vertices = (x = 0) => [{ x, z: 0 }, { x: x + 4, z: 0 }, { x: x + 4, z: 4 }, { x, z: 4 }];

test('completed previews produce the same IDs, proposal and schematic on every run', () => {
  const document = emptyDocument();
  const operations = [{ op: 'add_room' as const, floor_id: document.projectFloorPlan.activeFloorId,
    ref: 'study', label: 'Study', x: 0, z: 0, width: 5, depth: 4 }];
  const project = { name: 'Study', document };
  const first = stageDesignPreview(project, operations, true);
  const second = stageDesignPreview(project, operations, true);
  expect(first).toEqual(second);
  expect(renderPreview(first.preview.document, document.projectFloorPlan.activeFloorId)).toBe(
    renderPreview(second.preview.document, document.projectFloorPlan.activeFloorId));
});

test('polygon rooms share walls and require every affected room before moving a vertex', () => {
  const source = emptyDocument(), floor_id = source.projectFloorPlan.activeFloorId;
  const added = applyOperations(source, [
    { op: 'add_polygon_room', floor_id, ref: 'left', label: 'Left', vertices: vertices(), wall_thickness: .15 },
    { op: 'add_polygon_room', floor_id, ref: 'right', label: 'Right', vertices: vertices(4), wall_thickness: .15 },
  ]);
  const fp = added.document.projectFloorPlan.floors[0].state;
  expect(fp.lineNodes).toHaveLength(6);
  expect(fp.lineSegments).toHaveLength(7);
  const node = fp.lineNodes.find(point => point.x === 4 && point.z === 0)!;
  expect(() => applyOperations(added.document, [{ op: 'move_wall_node', floor_id, id: node.id, x: 4, z: 1,
    affected_room_ids: [added.refs.left] }])).toThrow('every polygon');
  const moved = applyOperations(added.document, [{ op: 'move_wall_node', floor_id, id: node.id, x: 4, z: 1,
    affected_room_ids: [added.refs.left, added.refs.right] }]);
  expect(parseDocument(moved.document)).toBeDefined();
  expect(getScene(moved.document, { fields: ['walls'] }).entities[0]).toHaveProperty('node_ids');
  const removed = applyOperations(added.document, [{ op: 'remove_polygon_room', floor_id, id: added.refs.left }]);
  expect(removed.document.projectFloorPlan.floors[0].state.lineSegments).toHaveLength(4);
  expect(source.projectFloorPlan.floors[0].state.closedShapes).toHaveLength(0);
});

test('polygon openings round-trip and invalid geometry cannot mutate the source', () => {
  const source = emptyDocument(), floor_id = source.projectFloorPlan.activeFloorId;
  const added = applyOperations(source, [{ op: 'add_polygon_room', floor_id, ref: 'room', label: 'Study',
    vertices: vertices(), wall_thickness: .15 }]);
  const wall_id = added.document.projectFloorPlan.floors[0].state.lineSegments[0].id;
  const opened = applyOperations(added.document, [{ op: 'add_wall_opening', floor_id, wall_id, edge_index: 0,
    ref: 'door', type: 'door', position: 2, width: 1, height: 2, sill_height: 0 }]);
  expect(parseDocument(opened.document)).toBeDefined();
  expect(renderPreview(opened.document, floor_id)).toContain('<polygon');
  expect(() => applyOperations(opened.document, [{ op: 'remove_polygon_room', floor_id, id: added.refs.room }])).toThrow('openings');
  expect(() => applyOperations(source, [{ op: 'add_polygon_room', floor_id, ref: 'bad', label: 'Bad', wall_thickness: .15,
    vertices: [{ x: 0, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }, { x: 4, z: 0 }] }])).toThrow('intersect');
});

test('route analysis distinguishes a clear room from an obstructed passage', () => {
  const document = emptyDocument(), fp = document.projectFloorPlan.floors[0].state;
  fp.rooms.push({ id: 'room', label: 'Room', x: 0, z: 0, width: 6, depth: 4 });
  expect(checkRoute(fp, { x: 1, z: 2 }, { x: 5, z: 2 }).connected).toBe(true);
  fp.furniture.push({ id: 'barrier', type: 'gaming_desk', x: 3, z: 2, scale: 1, rotation: 0,
    targetWidth: 1, targetDepth: 4, targetHeight: 1 });
  expect(checkRoute(fp, { x: 1, z: 2 }, { x: 5, z: 2 }).connected).toBe(false);
  expect(checkRoute(fp, { x: 0, z: 0 }, { x: 5, z: 2 }).reason).toBe('endpoint_blocked');
});

test('snapshot comparison includes unsaved geometry and finish changes', () => {
  const before = emptyDocument(), after = structuredClone(before);
  after.projectFloorPlan.floors[0].state.rooms.push({ id: 'room', label: 'New room', x: 0, z: 0, width: 4, depth: 4 });
  after.sceneConfig.ambientIntensity = 1;
  const diff = compareSnapshots(before, after);
  expect(diff.counts.added).toBe(1);
  expect(diff.counts.modified).toBe(1);
});

test('quantities count gaming systems rather than their individual components', () => {
  const document = emptyDocument(), floor_id = document.projectFloorPlan.activeFloorId;
  const added = applyOperations(document, [
    { op: 'place_furniture', floor_id, ref: 'pc', asset_id: 'gaming_pc', x: 1, z: 1, rotation: 0 },
    { op: 'place_furniture', floor_id, ref: 'monitor', asset_id: 'gaming_monitor', x: 2, z: 1, rotation: 0 },
  ]);
  expect(inspectRequirements(added.document, undefined, [{ item: 'gaming pc', quantity: 2 }])[0].status).toBe('unsupported');
});

test('connected route crosses a shared wall only through a doorway', () => {
  const document = emptyDocument(), fp = document.projectFloorPlan.floors[0].state;
  fp.rooms.push({ id: 'left', label: 'Left', x: 0, z: 0, width: 4, depth: 4 },
    { id: 'right', label: 'Right', x: 4, z: 0, width: 4, depth: 4 });
  const from = { x: 2, z: 2 }, to = { x: 6, z: 2 };
  expect(checkRoute(fp, from, to).connected).toBe(false);
  fp.openings.push({ id: 'door', roomId: 'left', wall: 'east', type: 'door', variant: 'door-swing-single',
    position: 2, width: 1.4, height: 2, sillHeight: 0, swingDirection: 'inward' });
  expect(checkRoute(fp, from, to).connected).toBe(true);
  fp.openings[0].type = 'window';
  expect(checkRoute(fp, from, to).connected).toBe(false);
});

test('an unrelated edit can preserve a legacy invalid opening while changes to its host are checked', () => {
  const document = emptyDocument(), floor_id = document.projectFloorPlan.activeFloorId;
  const fp = document.projectFloorPlan.floors[0].state;
  fp.rooms.push({ id: 'room', label: 'Room', x: 0, z: 0, width: 4, depth: 4 });
  fp.openings.push({ id: 'bad', roomId: 'room', wall: 'north', type: 'door', variant: 'door-swing-single',
    position: 8, width: 1, height: 2, sillHeight: 0, swingDirection: 'inward' });
  expect(() => applyOperations(document, [{ op: 'add_floor', ref: 'upper', label: 'Upper', height: 3 }])).not.toThrow();
  expect(() => applyOperations(document, [{ op: 'update_room', floor_id, id: 'room', width: 3 }])).toThrow('invalid geometry');
});

test('polygon furniture requirements and finishes use the selected polygon scope', () => {
  const source = emptyDocument(), floor_id = source.projectFloorPlan.activeFloorId;
  const result = applyOperations(source, [
    { op: 'add_polygon_room', floor_id, ref: 'room', label: 'Gaming', wall_thickness: .15, vertices: vertices() },
    { op: 'set_room_material', floor_id, room_id: 'room', domain: 'floor', material_id: 'plain' },
    { op: 'place_furniture', floor_id, ref: 'pc', asset_id: 'gaming_pc', x: 2, z: 2, rotation: 0 },
  ]);
  expect(inspectRequirements(result.document, undefined, [{ item: 'gaming pc', room_id: result.refs.room, quantity: 1 }])[0].status).toBe('placed');
  expect(result.document.sceneConfig.rooms.find(room => room.roomId === result.refs.room)?.floorMaterial).toBe('plain');
  expect(validateDocument(result.document).some(issue => issue.code === 'furniture_outside_room')).toBe(false);
});

test('moving a furnished room with carry_contents moves the contents by the same displacement', () => {
  const source = emptyDocument(), floor_id = source.projectFloorPlan.activeFloorId;
  const result = applyOperations(source, [
    { op: 'add_room', floor_id, ref: 'room', label: 'Study', x: 0, z: 0, width: 5, depth: 5 },
    { op: 'place_furniture', floor_id, ref: 'pc', asset_id: 'gaming_pc', x: 2, z: 2, rotation: 0 },
  ]);
  const moved = applyOperations(result.document, [{ op: 'update_room', floor_id, id: result.refs.room, x: 3, z: 4, carry_contents: true }]);
  const fp = moved.document.projectFloorPlan.floors[0].state;
  expect(fp.rooms[0]).toMatchObject({ x: 3, z: 4 });
  expect(fp.furniture[0]).toMatchObject({ x: 5, z: 6 });
  expect(result.document.projectFloorPlan.floors[0].state.furniture[0]).toMatchObject({ x: 2, z: 2 });
});

test('dense room overlaps cannot produce unbounded diagnostic payloads', () => {
  const document = emptyDocument(), fp = document.projectFloorPlan.floors[0].state;
  fp.rooms = Array.from({ length: 40 }, (_, i) => ({ id: String(i), label: 'Room', x: 0, z: 0, width: 4, depth: 4 }));
  const warnings = validateDocument(document);
  expect(warnings).toHaveLength(101);
  expect(warnings.at(-1)?.code).toBe('diagnostics_truncated');
});

test('project reads expose polygon edit IDs and preserve gaming furniture dimensions', () => {
  const source = emptyDocument(), floor_id = source.projectFloorPlan.activeFloorId;
  const result = applyOperations(source, [
    { op: 'add_polygon_room', floor_id, ref: 'room', label: 'Study', vertices: vertices(), wall_thickness: .15 },
    { op: 'place_furniture', floor_id, ref: 'desk', asset_id: 'gaming_desk', x: 2, z: 2, width: 1.5, depth: .7, rotation: 0 },
  ]);
  const floor = summarize(result.document).floors[0];
  expect(floor.polygon_rooms[0]).toHaveProperty('entity_hash');
  expect(floor.wall_nodes).toHaveLength(4);
  expect(floor.wall_segments).toHaveLength(4);
  expect(floor.furniture[0]).toMatchObject({ targetWidth: 1.5, targetDepth: .7 });
});
