import { emptyDocument } from '../document';
import { inspectionToolsEnabled, registerInspectionTools } from '../inspection-tools';
import { checkLayout, getRoomSummary, getScene, LAYOUT_RULES } from '../scene-inspection';
import type { EditorOpening } from '../../components/workspace/lib/constants';
import type { PlacedFurniture } from '../../components/workspace/lib/furniture-constants';
import type { PlacedLight } from '../../components/workspace/lights-constant';

function item(id: string, x: number, z: number, changes: Partial<PlacedFurniture> = {}): PlacedFurniture {
  return { id, type: 'gaming_desk', x, z, scale: 1, rotation: 0, targetWidth: .6, targetDepth: .6, targetHeight: .75, ...changes };
}

function opening(changes: Partial<EditorOpening> = {}): EditorOpening {
  return { id: 'entry', roomId: 'zone', wall: 'north', type: 'door', variant: 'door-swing-single',
    position: 1.5, width: 1, height: 2, sillHeight: 0, swingDirection: 'inward', ...changes };
}

function light(changes: Partial<PlacedLight> = {}): PlacedLight {
  return { id: 'pendant', type: 'ceiling_pendant', x: 2, z: 2, heightOffset: 2.3,
    color: '#ffffff', intensity: 2, castShadow: false, scale: 1, ...changes };
}

function fixture() {
  const document = emptyDocument();
  const floor = document.projectFloorPlan.floors[0];
  floor.state.rooms.push({ id: 'zone', label: 'Lounge', x: 0, z: 0, width: 8, depth: 6 });
  floor.state.lights.push(light());
  document.sceneConfig.rooms.push({ roomId: 'zone', floorMaterial: 'tile-ceramic', wallMaterial: 'brick-white' });
  return { document, floor, state: floor.state };
}

const fixtures = {
  collisions: (state: ReturnType<typeof fixture>['state']) => state.furniture.push(item('a', 3, 3), item('b', 3.1, 3)),
  door_swing: (state: ReturnType<typeof fixture>['state']) => {
    state.openings.push(opening());
    state.furniture.push(item('a', 1.2, .45));
  },
  window_blocking: (state: ReturnType<typeof fixture>['state']) => {
    state.openings.push(opening({ type: 'window', variant: 'window-fixed', sillHeight: .5, height: 1 }));
    state.furniture.push(item('a', 1.5, .3));
  },
  walkway: (state: ReturnType<typeof fixture>['state']) => state.openings.push(opening({ width: .65 })),
  seat_clearance: (state: ReturnType<typeof fixture>['state']) =>
    state.furniture.push(item('seat', 3, 3, { type: 'gaming_chair' }), item('a', 3, 3.9, { type: 'bookcase' })),
  out_of_bounds: (state: ReturnType<typeof fixture>['state']) => state.furniture.push(item('a', 7.9, 3)),
  bare_surfaces: (_: ReturnType<typeof fixture>['state'], document: ReturnType<typeof emptyDocument>) => {
    document.sceneConfig.rooms[0].floorMaterial = 'plain';
  },
  lighting: (state: ReturnType<typeof fixture>['state']) => { state.lights[0].intensity = 0; },
  floating: (state: ReturnType<typeof fixture>['state']) => state.furniture.push(item('a', 3, 3, { heightOffset: 1 })),
  wall_intersection: (state: ReturnType<typeof fixture>['state']) => state.furniture.push(item('a', 3, .17)),
  rug_alignment: (state: ReturnType<typeof fixture>['state']) => state.furniture.push(item('rug', 3, 3, { type: 'gaming_rug_rect' })),
  dining_seating: (state: ReturnType<typeof fixture>['state']) => state.furniture.push(
    item('chair', 3, 2, { type: 'chair' }), item('table', 3, 3, { type: 'dining_table' })),
  lounge_seating: (state: ReturnType<typeof fixture>['state']) => state.furniture.push(
    item('seat', 3, 2, { type: 'sofa_dune' }), item('coffee', 3, 3, { type: 'coffee_table' })),
  plan_readability: (state: ReturnType<typeof fixture>['state']) => { state.rooms[0].label = 'Overlong label '.repeat(10); },
};

test.each(LAYOUT_RULES)('%s reports a failing fixture and accepts the clear fixture', rule => {
  const { document, state } = fixture();
  expect(checkLayout(document, { rules: [rule] }).issues).toEqual([]);
  fixtures[rule](state, document);
  const result = checkLayout(document, { rules: [rule] });
  expect(result.issues).toEqual([expect.objectContaining({ rule, entity_ids: expect.any(Array), fix_hint: expect.any(String) })]);
});

test.each(['chair', 'studio_chair_cane', 'studio_chair_woven'] as const)('%s faces its dining table at 90 degrees', type => {
  const { document, state } = fixture();
  const chair = item('seat', 2, 3, { type, rotation: Math.PI / 2 });
  state.furniture.push(chair, item('table', 3, 3, { type: 'studio_dining_round' }));
  const issues = () => checkLayout(document, { rules: ['dining_seating', 'seat_clearance'] }).issues;
  expect(issues()).toEqual([]);
  chair.rotation = -Math.PI / 2;
  expect(issues()).toMatchObject([{ rule: 'dining_seating' }]);
});

test('a sofa checks clearance in front of the cushions', () => {
  const { document, state } = fixture();
  const sofa = item('seat', 3, 2, { type: 'sofa_dune' });
  state.furniture.push(sofa, item('table', 3, 3, { type: 'coffee_table' }));
  const issues = () => checkLayout(document, { rules: ['seat_clearance'] }).issues;
  expect(issues()).toEqual([]);
  sofa.rotation = Math.PI;
  expect(issues()).toMatchObject([{ entity_ids: ['seat', 'table'] }]);
});

test.each(['door-swing-single', 'door-pivot'] as const)('%s respects hinge reversal and outward travel', variant => {
  const { document, state } = fixture();
  const door = opening({ variant });
  state.openings.push(door);
  state.furniture.push(item('box', 1.85, .7, { targetWidth: .1, targetDepth: .1 }));
  const issues = () => checkLayout(document, { rules: ['door_swing'] }).issues;
  expect(issues()).toEqual([]);
  door.flipped = true;
  expect(issues()).toHaveLength(1);
  door.swingDirection = 'outward';
  expect(issues()).toEqual([]);
});

test('checks dining chair pullback instead of treating its own table as a blocker', () => {
  const { document, state } = fixture();
  state.furniture.push(item('chair', 3, 2, { type: 'chair', rotation: Math.PI }),
    item('table', 3, 3, { type: 'dining_table' }));
  const issues = () => checkLayout(document, { rules: ['seat_clearance'] }).issues;
  expect(issues()).toEqual([]);
  state.furniture.push(item('behind', 3, 1.2));
  expect(issues()).toEqual([expect.objectContaining({ entity_ids: ['chair', 'behind'], fix_hint: expect.stringContaining('pullback') })]);
});

test('looks up openings and effective finishes, with free wall spans and floor area', () => {
  const { document, state, floor } = fixture();
  state.openings.push(opening());
  state.furniture.push(item('desk', 3, 3));
  const result = getRoomSummary(document, 'zone', floor.id);
  expect(result.dimensions).toMatchObject({ width: 8, depth: 6, area_m2: 48 });
  expect(result.free_floor_area_estimate_m2).toBeCloseTo(47.64);
  expect(result.free_wall_segments.filter(span => span.edge === 'north').map(span => span.length)).toEqual([1, 6]);
  expect(result.finishes.floor).toBe('tile-ceramic');
  expect(result.lighting.fixture_count).toBe(1);
  expect(() => getRoomSummary(document, 'absent')).toThrow('Room not found');
});

test('paginates a filtered saved scene and excludes other floors', () => {
  const { document, floor, state } = fixture();
  state.furniture.push(item('a', 1, 1), item('b', 2, 2));
  document.projectFloorPlan.floors.push({ ...structuredClone(floor), id: 'upstairs', order: 1 });
  const first = getScene(document, { floor: floor.id, fields: ['furniture'], limit: 1 });
  expect(first.entities).toEqual([expect.objectContaining({ id: 'a', field: 'furniture', floor_id: floor.id, x: 1, width: .6 })]);
  expect(typeof first.next_cursor).toBe('string');
  const second = getScene(document, { floor: floor.id, fields: ['furniture'], limit: 1, cursor: first.next_cursor! });
  expect(second.entities.map(entity => entity.id)).toEqual(['b']);
  expect(second.next_cursor).toBeNull();
  expect(() => getScene(document, { floor: 'absent' })).toThrow('Floor not found');
});

test('reports a legacy polygon and avoids flagging rugs under furniture as solid collisions', () => {
  const { document, state, floor } = fixture();
  state.rooms.length = 0;
  const coordinates = [[0, 0], [4, 0], [3, 4], [0, 4]];
  state.lineNodes = coordinates.map(([x, z], i) => ({ id: 'node-' + i, x, z }));
  state.closedShapes.push({ id: 'polygon', nodeIds: state.lineNodes.map(node => node.id) });
  state.furniture.push(item('chair', 2, 2, { type: 'chair' }), item('rug', 2, 2, { type: 'gaming_rug_rect' }));
  expect(getRoomSummary(document, 'polygon', floor.id).dimensions.area_m2).toBe(14);
  expect(checkLayout(document, { rules: ['collisions', 'out_of_bounds', 'rug_alignment'] }).issues).toEqual([]);
});

test('keeps a representative two-floor inspection within the latency target', () => {
  const { document, floor, state } = fixture();
  state.openings.push(opening());
  for (let i = 0; i < 120; i++) state.furniture.push(item('item-' + i, 1 + (i % 12) * .5, 1 + Math.floor(i / 12) * .46,
    { targetWidth: .28, targetDepth: .28 }));
  document.projectFloorPlan.floors.push({ ...structuredClone(floor), id: 'upstairs', order: 1 });
  const samples = Array.from({ length: 20 }, () => {
    const start = performance.now();
    checkLayout(document);
    return performance.now() - start;
  }).sort((a, b) => a - b);
  expect(samples[18]).toBeLessThan(1500);
});

test('registered tools have read annotations and use the project service', async () => {
  const { document, floor } = fixture();
  const project = '00000000-0000-4000-8000-000000000001';
  const get = jest.fn(async () => ({ id: project, name: 'Project', document }));
  const server = new McpServer({ name: 'inspection-test', version: '1.0.0' });
  const client = new Client({ name: 'test', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const originalFlag = process.env.MCP_SCENE_INSPECTION;
  process.env.MCP_SCENE_INSPECTION = 'true';
  try { registerInspectionTools(server, { get }); }
  finally {
    if (originalFlag === undefined) delete process.env.MCP_SCENE_INSPECTION;
    else process.env.MCP_SCENE_INSPECTION = originalFlag;
  }
  expect(inspectionToolsEnabled(undefined, 'production')).toBe(false);
  expect(inspectionToolsEnabled('true', 'production')).toBe(true);
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    const { tools } = await client.listTools();
    expect(tools.map(tool => tool.name)).toEqual(['review_workspace', 'get_scene', 'get_room_summary', 'check_layout']);
    for (const tool of tools) expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    const result = await client.callTool({ name: 'get_scene', arguments: { project_id: project, floor: floor.id, fields: ['rooms'] } });
    expect(get).toHaveBeenCalledWith(project);
    expect(result.structuredContent).toMatchObject({ result: { entities: [expect.objectContaining({ id: 'zone' })] } });
    const invalid = await client.callTool({ name: 'check_layout', arguments: { project_id: project, rules: ['bad-rule'] } });
    expect(invalid.isError).toBe(true);
    const review = await client.callTool({ name: 'review_workspace', arguments: { project_id: project, floor: floor.id } });
    expect(review.structuredContent).toMatchObject({ result: { evidence: 'scene_data', status: 'passed' } });
    expect(get).toHaveBeenCalledTimes(2);
  } finally {
    await client.close();
    await server.close();
  }
});
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

test('flags a row of dining chairs on one side even when every chair faces the table', () => {
  const { document, state } = fixture();
  state.furniture.push(item('table', 4, 3, { type: 'dining_table', targetWidth: 2.4, targetDepth: 1 }),
    ...[3.3, 4, 4.7].map((x, i) => item('chair-' + i, x, 2.15, { type: 'chair', rotation: Math.PI })));
  const issues = () => checkLayout(document, { rules: ['dining_seating'] }).issues;
  expect(issues()).toEqual([expect.objectContaining({ fix_hint: expect.stringContaining('one side') })]);
  const chair = state.furniture[3];
  chair.z = 3.85;
  chair.rotation = 0;
  expect(issues()).toEqual([]);
});
