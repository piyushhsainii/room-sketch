// Real SDK and HTTP transport; only persistence and token lookup are replaced.
jest.mock('../auth', () => {
  const actual = jest.requireActual('../auth');
  const { McpToolError } = jest.requireActual('../errors');
  return { ...actual, authenticate: jest.fn(async (request: Request) => {
    const token = request.headers.get('authorization');
    if (token !== 'Bearer test-write' && token !== 'Bearer test-read')
      throw new McpToolError('unauthorized', 'Invalid token.');
    return { tokenId: 'token', userId: 'owner', scopes: token === 'Bearer test-read' ? ['projects:read'] : ['projects:read', 'projects:write'], projectIds: null };
  }) };
});
jest.mock('../service', () => {
  const { emptyDocument } = jest.requireActual('../document');
  const { McpToolError } = jest.requireActual('../errors');
  const document = emptyDocument(); document.revision = '00000000-0000-4000-8000-000000000001';
  document.projectFloorPlan.activeFloorId = document.projectFloorPlan.floors[0].id;
  const receipts = new Map();
  return { payloadHash: (input: unknown) => JSON.stringify(input), planError: (e: unknown) => e,
    ProjectService: class {
      async plan() { return { id: 'free', features: new Set() }; }
      async list() { return { projects: [{ id: '00000000-0000-4000-8000-000000000002', name: 'Test' }], next_offset: null }; }
      async get() { return { name: 'Test', document: structuredClone(document) }; }
      async changesSince() { return { entities: [], counts: { added: 0, modified: 0, removed: 0 }, more: true }; }
      async receipt(id: string) { return receipts.get(id) ?? null; }
      async write(args: { create?: boolean; baseRevision: string; document: typeof document; projectId: string; result: object; requestId: string }) {
        if (!args.create && args.baseRevision !== document.revision) throw new McpToolError('revision_conflict', 'Read the latest project.');
        Object.assign(document, args.document, { revision: '00000000-0000-4000-8000-000000000003' });
        const result = { ...args.result, revision: document.revision, project_id: args.projectId };
        receipts.set(args.requestId, result); return result;
      }
    } };
});

import { handleMcp } from '../handler';
import * as activity from '@/lib/live-agent/server';
import { McpToolError } from '../errors';
import { authenticate } from '../auth';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

let sequence = 0;
async function rpc(method: string, params: unknown, token = 'test-write') {
  const response = await handleMcp(new Request('https://roomsketch.example/api/mcp', { method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++sequence, method, params }) }));
  return { status: response.status, body: await response.json() };
}
function value(response: Awaited<ReturnType<typeof rpc>>) { return JSON.parse(response.body.result.content[0].text); }
beforeAll(() => { process.env.MCP_ENABLED = 'true'; process.env.MCP_REQUIRE_PREVIEW = 'false'; process.env.MCP_PREVIEW_SIGNING_KEY = 'test-preview-signing-key'; });
afterAll(() => { delete process.env.MCP_ENABLED; });

test('reconstruction contracts expose nested schemas, stable draft refs and honest readiness levels', async () => {
  const call = async (name: string, args: object) => value(await rpc('tools/call', { name, arguments: args }));
  const schema = await call('get_build_schema', {});
  expect(schema.build.json_schema.properties.design_brief.properties.brief.type).toBe('string');
  expect(schema.build.json_schema.properties.requested_requirements.items.properties.item.type).toBe('string');
  expect(schema.build.coordinate_conventions.roof_sections).toContain('corner');
  expect(await call('get_capabilities', {})).toMatchObject({ build_contract: 'workspace-build-v2', schema_hash: expect.stringMatching(/^[a-f0-9]{64}$/), renderer_version: 'physical-walls-v1' });
  const input = { name: 'Draft reference', request_id: '00000000-0000-4000-8000-000000000801',
    build_json: JSON.stringify({ handoff: 'reference_verified', batches: [[{ op: 'add_room', floor_id: 'ground', ref: 'room', label: 'Room', x: 0, z: 0, width: 6, depth: 6 }]] }) };
  const preview = await call('preview_workspace_build', { ...input, preview_view: 'review' });
  expect(preview.ready).toBe(false);
  expect(preview.next_action.tool).toBeUndefined();
  expect(preview.readiness).toMatchObject({ schema_valid: true, reference_verified: false, native_visual_review: 'unavailable' });
  expect(preview.refs.room).toEqual(expect.any(String));
  const page = await call('inspect_workspace_draft', { ...input, limit: 1, proposal_hash: preview.proposal_hash });
  expect(page.entities[0]).toMatchObject({ label: 'Room', refs: ['room'] });
  expect((await call('inspect_workspace_draft', { ...input, proposal_hash: 'changed' })).error.code).toBe('stale_draft');
  expect((await call('save_workspace_build', { ...input, preview_token: preview.preview_token })).error.code).toBe('native_review_required');
});

test('runtime geometry diagnostics identify the failing operation instead of requiring trial previews', async () => {
  const result = value(await rpc('tools/call', { name: 'preview_workspace_build', arguments: {
    name: 'Bad target', request_id: '00000000-0000-4000-8000-000000000802', preview_view: 'none', build_json: JSON.stringify({ batches: [[
      { op: 'add_room', floor_id: 'missing-floor', ref: 'bedroom', label: 'Bedroom', x: 0, z: 0, width: 4, depth: 4 },
    ]] }),
  } }));
  expect(result.error).toMatchObject({ code: 'not_found', details: { batch_index: 0, operation_index: 0, ref: 'bedroom', op: 'add_room', floor_id: 'missing-floor' } });
});

test('official SDK client connects, negotiates, and calls a tool over the HTTP adapter', async () => {
  const client = new Client({ name: 'integration-test', version: '1' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL('https://roomsketch.example/api/mcp'), {
      fetch: async (url, init) => handleMcp(new Request(url, init)),
      requestInit: { headers: { Authorization: 'Bearer test-read' } },
    }));
    expect((await client.listTools()).tools.map(tool => tool.name)).toContain('generate_furniture_glb');
    const result = await client.callTool({ name: 'get_capabilities', arguments: {} });
    expect(result.isError).not.toBe(true);
    expect(JSON.stringify(result.content)).toContain('metres');
    const model = await client.callTool({ name: 'generate_furniture_glb', arguments: { asset_id: 'cafe_counter', width: 4.2 } });
    expect(model.isError).not.toBe(true);
    const asset = (model.structuredContent as { result: { data: string; width: number } }).result;
    const glb = Buffer.from(asset.data, 'base64');
    expect(glb.subarray(0, 4).toString()).toBe('glTF');
    expect(glb.readUInt32LE(8)).toBe(glb.length);
    const scene = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    expect(scene.nodes.some((node: { scale: number[] }) => node.scale[0] === 4.2)).toBe(true);
  } finally { await client.close(); }
});

test('HTTP initialization, tool discovery, resources and prompts work through the SDK', async () => {
  const init = await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  expect(init.status).toBe(200); expect(init.body.result.serverInfo.name).toBe('roomsketch');
  const tools = await rpc('tools/list', {});
  expect(tools.body.result.tools.map((tool: { name: string }) => tool.name)).toContain('apply_changes');
  const resources = await rpc('resources/read', { uri: 'roomsketch://guide' });
  expect(resources.body.result.contents[0].text).toContain('revision_conflict');
  const prompt = await rpc('prompts/get', { name: 'design_house', arguments: { brief: 'Two bedrooms' } });
  expect(prompt.body.result.messages[0].content.text).toContain('Two bedrooms');
  const workspace = await rpc('prompts/get', { name: 'design_workspace', arguments: { brief: 'Training studio' } });
  expect(workspace.body.result.messages[0].content.text).toContain('get_design_guidance');
});

test('design review is opt-in on the existing read-only layout tool', async () => {
  const args = { project_id:'00000000-0000-4000-8000-000000000002' };
  const call = async (options: object) => value(await rpc('tools/call', { name:'check_layout', arguments:{ ...args, ...options } }, 'test-read'));
  expect((await call({})).design_review).toBeUndefined();
  const reviewed = await call({ design_review:{ width:.9, targets:{ storage:1.2 } } });
  expect(reviewed.design_review).toMatchObject({ width_m:.9, targets_m:{ storage:1.2 }, routes:[], suggested_move:null });
  expect(reviewed.revision).toBeDefined();
});

test('targeted discovery reduces payloads while retaining exact operation fields and full guidance', async () => {
  const call = async (name: string, args: object) => value(await rpc('tools/call', { name, arguments: args }));
  const operations = 'add_room,place_furniture,add_light';
  const compact = await call('get_build_schema', { operations });
  const full = await call('get_build_schema', { operations, full: true });
  const summary = await call('get_build_schema', { operations, summary: true });
  expect(summary.schemas).toEqual(compact.schemas);
  expect(summary.build.json_schema).toBeUndefined();
  expect(JSON.stringify(summary).length).toBeLessThan(JSON.stringify(compact).length * 0.5);
  const repeat = await call('get_build_schema', { operations: 'add_light,place_furniture,add_room' });
  expect(repeat.build.json_schema).toEqual(compact.build.json_schema);
  expect(repeat.schemas[0].op).toBe('add_light');
  const other = await call('get_build_schema', { operations: 'add_light' });
  expect(other.build.json_schema).not.toEqual(compact.build.json_schema);
  expect(compact.schemas).toEqual(full.schemas);
  expect(compact.build.json_schema.properties.design_plan).toEqual(full.build.json_schema.properties.design_plan);
  expect(JSON.stringify(compact).length).toBeLessThan(JSON.stringify(full).length * 0.6);
  const quick = await call('get_design_guidance', {});
  const detailed = await call('get_design_guidance', { full: true });
  const targeted = await call('get_design_guidance', { topics: ['furniture_models', 'lighting'] });
  expect(targeted).toMatchObject({ furniture_models: detailed.furniture_models, lighting: detailed.lighting });
  expect(JSON.stringify(quick).length).toBeLessThan(JSON.stringify(detailed).length * 0.4);
});

test('batched catalog searches match individual searches and preserve result ordering', async () => {
  const call = async (name: string, args: object) => value(await rpc('tools/call', { name, arguments: args }));
  const searches = [{ kind: 'furniture', query: 'sofa', limit: 3 }, { kind: 'materials', query: 'wood', domain: 'floor', limit: 3 }];
  const individual = await Promise.all(searches.map(search => call('search_catalog', search)));
  const batch = await call('search_catalog_batch', { searches });
  expect(batch.results).toEqual(individual.map(({ ok, warnings, request_id, data, ...result }) => data ?? result));
});

test('workspace guidance and suitability search guide fixture and surface selection', async () => {
  const capabilities = value(await rpc('tools/call', { name: 'get_capabilities', arguments: {} }));
  expect(capabilities.features).toMatchObject({ reference_furniture: true, fixture_power_control: true, clickable_3d_light_controls: true });
  expect(capabilities.lighting_power).toMatchObject({ fixture_field: 'enabled', master_field: 'lights_enabled', rgb_required: false });
  const models = value(await rpc('tools/call', { name: 'get_design_guidance', arguments: { topic: 'furniture_models' } }));
  expect(models.furniture_models.join(' ')).toContain('reference-modern-v1');
  const guidance = value(await rpc('tools/call', { name: 'get_design_guidance', arguments: { topic: 'lighting' } }));
  expect(guidance.lighting.join(' ')).toMatch(/general, task and accent/);
  const lights = value(await rpc('tools/call', { name: 'search_catalog', arguments: { kind: 'lights', query: 'retail display' } }));
  expect(lights.entries).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'track_lighting', anchor: 'point' })]));
  const materials = value(await rpc('tools/call', { name: 'search_catalog', arguments: { kind: 'materials', domain: 'floor' } }));
  expect(materials.entries).not.toHaveLength(0);
  expect(materials.entries.every((entry: { domains: string[]; roughness: number }) => entry.domains.includes('floor') && typeof entry.roughness === 'number')).toBe(true);
});

test('MCP discovers and previews a grey leather sofa using the published furnishing workflow', async () => {
  const { ProjectService } = jest.requireMock('../service');
  const plan = jest.spyOn(ProjectService.prototype, 'plan').mockResolvedValue({ id: 'pro', features: new Set(['fullMaterials']) });
  try {
  const call = async (name: string, args: object) => value(await rpc('tools/call', { name, arguments: args }));
  expect(await call('get_capabilities', {})).toMatchObject({ features: { furniture_material_editing: true, furniture_material_tint: true },
    furniture_finishes: { guidance_topic: 'furniture_finishes', prompt: 'restyle_furniture' } });
  const schema = await call('get_build_schema', { operations: 'place_furniture,move_furniture' });
  for (const operation of schema.schemas) {
    expect(operation.fields.material_id).toBeDefined();
    expect(operation.fields.material_tint).toBeDefined();
  }
  const guidance = await call('get_design_guidance', { topic: 'furniture_finishes' });
  expect(guidance.furniture_finishes.join(' ')).toContain('material_tint');
  const prompt = await rpc('prompts/get', { name: 'restyle_furniture', arguments: { brief: 'Bigger grey leather sofas' } });
  expect(prompt.body.result.messages[0].content.text).toContain('Bigger grey leather sofas');
  const preview = await call('preview_workspace_build', { name: 'Grey leather furnishing preview',
    request_id: '00000000-0000-4000-8000-000000001917', preview_view: 'none', build_json: JSON.stringify({ batches: [[
      { op: 'add_room', floor_id: 'ground', ref: 'lounge', label: 'Lounge', x: 0, z: 0, width: 8, depth: 6 },
      { op: 'place_furniture', floor_id: 'ground', ref: 'sofa', asset_id: 'sofa', x: 4, z: 3,
        width: 3.6, depth: 1.15, material_id: 'leather-012', material_tint: '#8C8F93' },
    ]], requested_requirements: [{ item: 'leather-012', kind: 'catalog' }] }) });
  expect(preview.error).toBeUndefined();
  expect(preview.requirements).toEqual(expect.arrayContaining([expect.objectContaining({ item: 'leather-012', status: 'placed' })]));
  } finally { plan.mockRestore(); }
});

test('catalog tools expose alias reasons, cursor paging and account-plan filtering', async () => {
  const lookup = value(await rpc('tools/call', { name: 'search_catalog', arguments: { query: 'gaming system' } }, 'test-read'));
  expect(lookup.entries).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'gaming_console', match_reason: 'alias' })]));
  const args = { name: 'list_materials', arguments: { domain: 'floor', limit: 1 } };
  const first = value(await rpc('tools/call', args, 'test-read'));
  const second = value(await rpc('tools/call', { ...args, arguments: { ...args.arguments, cursor: first.next_cursor } }, 'test-read'));
  expect(first.entries[0].id).not.toBe(second.entries[0].id);
  const restricted = value(await rpc('tools/call', { name: 'get_catalog_item', arguments: { id: 'wood-walnut', kind: 'materials' } }, 'test-read'));
  expect(restricted.error.code).toBe('not_found');
});

test('GLB generation accepts a mixed-shape assembly and derives its dimensions', async () => {
  const glb = value(await rpc('tools/call', { name: 'generate_furniture_glb', arguments: { asset_id: 'custom_model', model_parts: [
    { shape: 'box', position: [3, 2, 0], size: [2, .2, 1] },
    { shape: 'cylinder', position: [3, 1, 0], size: [.4, 2, .4], finish: 'metal' },
  ] } }));
  expect(glb).toMatchObject({ width: 2, height: 2.1, depth: 1 });
  const bytes = Buffer.from(glb.data, 'base64');
  const model = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
  expect(model.accessors).toHaveLength(6);
  expect(model.nodes[1].translation).toEqual([0, 1, 0]);
});

test('real MCP workflow previews, saves, replays a retry, and refuses a stale revision', async () => {
  const project_id = '00000000-0000-4000-8000-000000000002';
  const project = value(await rpc('tools/call', { name: 'get_project', arguments: { project_id } }));
  const operations = [{ op: 'add_room', floor_id: project.floors[0].id, ref: 'kitchen', label: 'Coffee Kitchen', x: 0, z: 0, width: 4, depth: 3 }];
  const preview = value(await rpc('tools/call', { name: 'preview_changes', arguments: { project_id, operations } }));
  expect(preview.proposed.floors[0].rooms).toHaveLength(1);
  expect(preview.proposed.style_profile.buildingType).toBe('cafe');
  expect(preview.proposed.roof).toMatchObject({ type: 'flat', visible: true });
  expect(preview.completion_skipped).toContainEqual({ item: 'outdoor seating', reason: 'the existing frontage has no clear seating bay' });
  const inferredFromRequest = value(await rpc('tools/call', { name: 'preview_changes',
    arguments: { project_id, operations, request_text: 'Scandinavian bakery and coffee shop' } }));
  expect(inferredFromRequest.style_profile.style).toBe('Scandinavian');
  const design_brief = { brief: 'A small residential kitchen', outdoor: false };
  const completedPreview = value(await rpc('tools/call', { name: 'preview_changes', arguments: { project_id, operations, design_brief } }));
  expect(completedPreview.proposed.roof).toMatchObject({ type: 'flat', visible: true });
  expect(completedPreview.proposed.floors[0].rooms[0].surface_finishes).toMatchObject({ floor: 'concrete' });
  const before = value(await rpc('tools/call', { name: 'get_project', arguments: { project_id } }));
  expect(before.floors[0].rooms).toHaveLength(0);
  const args = { project_id, operations, base_revision: project.revision, request_id: '00000000-0000-4000-8000-000000000004' };
  const saved = value(await rpc('tools/call', { name: 'apply_changes', arguments: args }));
  expect(saved.revision).not.toBe(project.revision);
  expect(saved.style_profile).toEqual(preview.style_profile);
  expect(saved.completion_skipped).toEqual(preview.completion_skipped);
  expect(saved.changes).toContain('Skipped outdoor seating: the existing frontage has no clear seating bay.');
  const retry = value(await rpc('tools/call', { name: 'apply_changes', arguments: args }));
  expect(retry.revision).toBe(saved.revision); expect(retry.replayed).toBe(true);
  const conflict = value(await rpc('tools/call', { name: 'apply_changes', arguments: { ...args, request_id: '00000000-0000-4000-8000-000000000005' } }));
  expect(conflict.error.code).toBe('revision_conflict');
  const after = value(await rpc('tools/call', { name: 'get_project', arguments: { project_id } }));
  expect(after.floors[0].rooms).toHaveLength(1);
  expect(after.floors[0].rooms[0].surface_finishes).toEqual(preview.proposed.floors[0].rooms[0].surface_finishes);
});

test('read-only tokens cannot mutate and invalid tool arguments are rejected', async () => {
  const response = await rpc('tools/call', { name: 'apply_changes', arguments: {
    project_id: '00000000-0000-4000-8000-000000000002', base_revision: null,
    request_id: '00000000-0000-4000-8000-000000000006',
    operations: [{ op: 'add_floor', ref: 'upper', label: 'Upper', height: 3 }],
  } }, 'test-read');
  expect(response.body.result.isError).toBe(true); expect(value(response).error.code).toBe('insufficient_scope');
  const invalid = await rpc('tools/call', { name: 'get_project', arguments: { project_id: 'not-a-uuid' } });
  expect(invalid.body.result?.isError || invalid.body.error).toBeTruthy();
});

test('HTTP denies missing credentials, foreign origins, oversized payloads, and disabled deployments', async () => {
  jest.mocked(authenticate).mockRejectedValueOnce(new McpToolError('unauthorized', 'Invalid token.'));
  expect((await rpc('tools/list', {}, 'invalid')).status).toBe(401);
  const origin = await handleMcp(new Request('https://roomsketch.example/api/mcp', { method: 'POST', headers: { Origin: 'https://evil.example' } }));
  expect(origin.status).toBe(403);
  const large = await handleMcp(new Request('https://roomsketch.example/api/mcp', { method: 'POST', headers: { Authorization: 'Bearer test-write' }, body: 'a'.repeat(256 * 1024 + 1) }));
  expect(large.status).toBe(413);
  process.env.MCP_ENABLED = 'false';
  expect((await rpc('tools/list', {})).status).toBe(503);
  process.env.MCP_ENABLED = 'true';
});

test('set_lighting_mood uses the existing preview and apply paths and defaults to a dry run', async () => {
  const project_id = '00000000-0000-4000-8000-000000000002';
  const initial = value(await rpc('tools/call', { name: 'get_project', arguments: { project_id } }));
  const floor_id = initial.floors[0].id;
  const saved = value(await rpc('tools/call', { name: 'apply_changes', arguments: {
    project_id, base_revision: initial.revision, request_id: '00000000-0000-4000-8000-000000000091', operations: [
      { op: 'add_room', floor_id, ref: 'room', label: 'Mood room', x: 30, z: 0, width: 4, depth: 4 },
      { op: 'add_light', floor_id, ref: 'strip', type: 'shelf_strip', anchor: { kind: 'room_wall', room_id: 'room', wall: 'north', position: 2 } },
    ],
  } }));
  const props = { project_id, floor_id, room_id: saved.refs.room, mood: 'cyberpunk' };
  const preview = value(await rpc('tools/call', { name: 'set_lighting_mood', arguments: props }, 'test-read'));
  const getStrip = (project: typeof initial) => project.floors[0].lights.find((light: { id: string }) => light.id === saved.refs.strip);
  expect(getStrip(preview.proposed).color).toBe('#A855F7');
  const before = value(await rpc('tools/call', { name: 'get_project', arguments: { project_id } }));
  expect(getStrip(before).color).toBe('#FFE5A8');
  const applyArgs = { ...props, dry_run: false, base_revision: preview.base_revision, request_id: '00000000-0000-4000-8000-000000000092' };
  const unauthorized = value(await rpc('tools/call', { name: 'set_lighting_mood', arguments: applyArgs }, 'test-read'));
  expect(unauthorized.error.code).toBe('insufficient_scope');
  const applied = value(await rpc('tools/call', { name: 'set_lighting_mood', arguments: applyArgs }));
  expect(applied.changes).toContain('Applied cyberpunk lighting to Mood room');
  expect(getStrip(value(await rpc('tools/call', { name: 'get_project', arguments: { project_id } }))).color).toBe('#A855F7');
});

test('preview receipts bind the exact proposal through the HTTP transport', async () => {
  const project_id = '00000000-0000-4000-8000-000000000002';
  const operations = [{ op: 'add_floor', ref: 'reviewed', label: 'Reviewed floor', height: 3 }];
  const preview = value(await rpc('tools/call', { name: 'preview_changes', arguments: { project_id, operations } }));
  expect(preview.preview_token).toEqual(expect.any(String));
  const request_id = '00000000-0000-4000-8000-000000000098';
  const args = { project_id, operations, request_id, base_revision: preview.base_revision, preview_token: preview.preview_token };
  const changed = value(await rpc('tools/call', { name: 'apply_changes', arguments: {
    ...args, operations: [{ ...operations[0], label: 'Unreviewed floor' }],
  } }));
  expect(changed.error.code).toBe('preview_mismatch');
  const saved = value(await rpc('tools/call', { name: 'apply_changes', arguments: args }));
  expect(saved.error).toBeUndefined();
  expect(value(await rpc('tools/call', { name: 'apply_changes', arguments: args })).replayed).toBe(true);
});

test('strict mode refuses unreviewed writes and compares alternatives against one revision', async () => {
  process.env.MCP_REQUIRE_PREVIEW = 'true';
  try {
    const project_id = '00000000-0000-4000-8000-000000000002';
    const operations = [{ op: 'add_floor', ref: 'strict', label: 'Strict', height: 3 }];
    const first = value(await rpc('tools/call', { name: 'get_project', arguments: { project_id } }));
    const request_id = '00000000-0000-4000-8000-000000000099';
    const missing = value(await rpc('tools/call', { name: 'apply_changes',
      arguments: { project_id, operations, base_revision: first.revision, request_id } }));
    expect(missing.error.code).toBe('preview_required');
    const compared = value(await rpc('tools/call', { name: 'compare_designs', arguments: {
      project_id, request_text: 'Study', alternatives: [
        { label: 'A', operations },
        { label: 'B', operations: [{ ...operations[0], label: 'Alternative' }] },
      ],
    } }));
    expect(compared.alternatives).toHaveLength(2);
    expect(compared.alternatives.every((choice: { applicable: boolean }) => choice.applicable)).toBe(true);
    expect(compared.alternatives[0].preview_token).not.toBe(compared.alternatives[1].preview_token);
    expect(compared.alternatives[0].schematic_preview.svg).toContain('<svg');
    const saved = value(await rpc('tools/call', { name: 'apply_changes', arguments: {
      project_id, operations, request_text: 'Study', base_revision: compared.base_revision, request_id,
      preview_token: compared.alternatives[0].preview_token,
    } }));
    expect(saved.error).toBeUndefined();
    expect(saved.proposal_hash).toBe(compared.alternatives[0].proposal_hash);
    expect(saved.refs).toEqual(compared.alternatives[0].refs);
  } finally { process.env.MCP_REQUIRE_PREVIEW = 'false'; }
});

test('a connector can preview and save a complete two-floor build in one revision', async () => {
  const project_id = '00000000-0000-4000-8000-000000000002';
  const before = value(await rpc('tools/call', { name: 'get_project', arguments: { project_id } }));
  const input = { name: 'Atomic Foundry', request_id: '00000000-0000-4000-8000-000000000123',
    build_json: JSON.stringify({ batches: [
      [{ op: 'add_room', floor_id: 'ground', ref: 'lobby', label: 'Lobby', x: 0, z: 0, width: 5, depth: 7 },
        { op: 'add_polygon_room', floor_id: 'ground', ref: 'pavilion', label: 'Pavilion',
          vertices: [{ x: 8, z: 0 }, { x: 12, z: 0 }, { x: 12, z: 4 }, { x: 8, z: 4 }],
          edge_refs: ['pavilion-north', 'pavilion-east', 'pavilion-south', 'pavilion-west'] },
        { op: 'add_floor', ref: 'upper', label: 'Upper Floor' }],
      [{ op: 'add_room', floor_id: 'upper', ref: 'gallery', label: 'Gallery', x: 0, z: 0, width: 5, depth: 7 },
        { op: 'add_opening', floor_id: 'ground', room_id: 'lobby', ref: 'lobby-entry', type: 'door', wall: 'south', position: 2.5, width: 1.2, height: 2.1 },
        { op: 'add_wall_opening', floor_id: 'ground', wall_id: 'pavilion-north', ref: 'pavilion-door',
          edge_index: 0, type: 'door', position: 2, width: 1, height: 2.1 },
        { op: 'add_stair', floor_id: 'ground', destination_floor_id: 'upper', ref: 'stairs', x: 1, z: 1, width: 1.2, depth: 3.6 }],
    ] }) };
  const tools = await rpc('tools/list', {});
  const listed = tools.body.result.tools.find((item: { name: string }) => item.name === 'save_workspace_build');
  expect(listed.inputSchema.properties.build_json.type).toBe('string');
  const call = async (name: string, args: object, token?: string) =>
    value(await rpc('tools/call', { name, arguments: args }, token));
  const preview = await call('preview_workspace_build', input);
  expect(preview.ready).toBe(true);
  expect(preview.next_action).toMatchObject({ tool: 'save_workspace_build', instruction: expect.stringContaining('save automatically') });
  expect(preview.floors).toMatchObject([{ rooms: 2, stairs: 1 }, { rooms: 1, stairs: 0 }]);
  expect(await call('get_project', { project_id })).toMatchObject({ revision: before.revision, floors: before.floors });
  const save = { ...input, preview_token: preview.preview_token };
  expect((await call('save_workspace_build', save, 'test-read')).error.code).toBe('insufficient_scope');
  expect((await call('save_workspace_build', { ...save, name: 'Changed' })).error.code).toBe('preview_mismatch');
  expect(await call('get_project', { project_id })).toMatchObject({ revision: before.revision, floors: before.floors });
  const saved = await call('save_workspace_build', save);
  expect(saved.editor_url).toContain(saved.project_id);
  expect(saved.proposal_hash).toBe(preview.proposal_hash);
  expect((await call('get_project', { project_id: saved.project_id })).floors).toMatchObject([
    { rooms: [{ label: 'Lobby' }], polygon_rooms: [{ label: 'Pavilion' }],
      openings: expect.arrayContaining([{ roomId: saved.refs['pavilion-north'] }].map(item => expect.objectContaining(item))), other_entities: { stairs: 1 } },
    { rooms: [{ label: 'Gallery' }] },
  ]);
  expect(await call('save_workspace_build', save)).toMatchObject({ project_id: saved.project_id, revision: saved.revision, replayed: true });
});

test('connector can discover required fields, find masonry, and see a blocked unsaved build', async () => {
  const call = (name: string, args: object, token?: string) => rpc('tools/call', { name, arguments: args }, token);
  const schema = value(await call('get_build_schema', { operations: 'add_wall_opening,update_room,unknown' }, 'test-read'));
  expect(schema.schemas).toMatchObject([
    { op: 'add_wall_opening', required: expect.arrayContaining(['wall_id', 'width', 'height', 'position']) },
    { op: 'update_room', required: expect.arrayContaining(['id']) },
  ]);
  expect(schema.unknown_operations).toEqual(['unknown']);
  expect(value(await call('list_materials', { query: 'stone' }, 'test-read')).entries[0])
    .toMatchObject({ id: 'stone-weathered-masonry', textured: true });
  const target = { name: 'Historic Gatehouse', request_id: '00000000-0000-4000-8000-000000000124' };
  const invalid = value(await call('preview_workspace_build', { ...target,
    build_json: JSON.stringify({ batches: [[{ op: 'add_wall_opening' }]] }) }, 'test-read'));
  expect(invalid.error).toMatchObject({ code: 'invalid_input', details: {
    issues: expect.arrayContaining([expect.objectContaining({ op: 'add_wall_opening', path: ['batches', 0, 0, 'wall_id'] })]),
  }, suggestions: [expect.stringContaining('get_build_schema')] });
  const input = { ...target, build_json: JSON.stringify({ batches: [[
    { op: 'add_room', floor_id: 'ground', ref: 'hall', label: 'Hall', x: 0, z: 0, width: 12, depth: 10 },
    { op: 'add_wall', floor_id: 'ground', ref: 'rampart', start: { x: -10, z: 14 }, end: { x: 22, z: 14 },
      height: 5.2, wall_thickness: 1.1, material_id: 'stone-weathered-masonry' },
    { op: 'add_wall_opening', floor_id: 'ground', ref: 'gate', wall_id: 'rampart', type: 'opening',
      variant: 'opening-archway', position: 16, width: 4.8, height: 4.2, arch_rise: 1.2 },
    { op: 'place_furniture', floor_id: 'ground', ref: 'first', asset_id: 'sofa', x: 6, z: 5 },
    { op: 'place_furniture', floor_id: 'ground', ref: 'second', asset_id: 'sofa', x: 6, z: 5 },
  ]] }) };
  const result = await call('preview_workspace_build', { ...input, preview_view: 'exterior' }, 'test-read');
  const preview = value(result);
  expect(preview).toMatchObject({ ready: false, visual_preview: { kind: 'schematic', requested_view: 'exterior' },
    workspace_review: { findings: expect.arrayContaining([expect.objectContaining({ code: 'collisions' })]) } });
  expect(result.body.result.content[1]).toMatchObject({ type: 'image', mimeType: 'image/png' });
  const refused = value(await call('save_workspace_build', { ...input, preview_token: preview.preview_token }));
  expect(refused.error.code).toBe('workspace_not_ready');
});

test('roof capability, operation fields and finish domain are available through MCP', async () => {
  const call = (name: string, args: object) => rpc('tools/call', { name, arguments: args }, 'test-read');
  expect(value(await call('get_capabilities', {}))).toMatchObject({ features: { roofs: true }, roofs: { types: expect.arrayContaining(['gable', 'hip', 'shed', 'flat']) } });
  expect(value(await call('get_build_schema', { operations: 'set_roof' })).schemas).toMatchObject([{ op: 'set_roof', required: ['floor_id', 'roof'] }]);
  const materials = value(await call('search_catalog', { kind: 'materials', domain: 'roof', query: 'paint' }));
  expect(materials.entries).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'paint', surface_domains: expect.arrayContaining(['roof']) })]));
  const project_id = '00000000-0000-4000-8000-000000000002';
  const project = value(await call('get_project', { project_id }));
  const preview = value(await rpc('tools/call', { name: 'preview_changes', arguments: {
    project_id, base_revision: project.revision,
    operations: [{ op: 'set_roof', floor_id: project.floors[0].id, roof: { type: 'gable', visible: true, color: '#E84E37', pitch: 35 } }],
    requested_requirements: [{ item: 'red gabled roof' }],
  } }));
  expect(preview.proposed.roof).toMatchObject({ type: 'gable', color: '#E84E37' });
  expect(preview.requirements).toEqual([expect.objectContaining({ item: 'red gabled roof', status: 'placed' })]);
  expect(preview.preview_token).toEqual(expect.any(String));
});

test('planned exterior builds ask only missing preferences and flag invalid room assignments before save', async () => {
  const call = async (name: string, args: object) => value(await rpc('tools/call', { name, arguments: args }));
  const plan = await call('plan_workspace_design', { source: 'exterior_photo', decided: ['architecture'] });
  expect(plan.questions.map((question: { key: string }) => question.key)).toEqual(['setting', 'detail', 'lighting', 'mood']);
  expect(plan.source_guidance).toContain('assumptions');
  expect(plan.discovery.catalog_batch).toMatchObject({ max_searches: 8 });
  expect(plan.discovery).toMatchObject({ schema_tool: 'get_build_schema', catalog_tool: 'search_catalog_batch' });
  const input = { name: 'Planned house', request_id: '00000000-0000-4000-8000-000000000803',
    build_json: JSON.stringify({
      design_plan: { source: 'exterior_photo', observations: ['Brick facade'], assumptions: ['Interior layout'],
        rooms: [{ floor_id: 'ground', room_id: 'room', purpose: 'Bedroom' }, { floor_id: 'ground', room_id: 'room', purpose: 'Studio' }],
        connections: [{ floor_id: 'ground', room_id: 'room', target_room_id: 'studio' }],
        stairs: [{ entity_id: 'stair', from: { floor_id: 'ground', room_id: 'room' }, to: { floor_id: 'upper', room_id: 'landing' } }] },
      batches: [[{ op: 'add_room', floor_id: 'ground', ref: 'room', label: 'Bedroom', x: 0, z: 0, width: 6, depth: 6 }]],
    }) };
  const preview = await call('preview_workspace_build', { ...input, preview_view: 'none' });
  expect(preview.ready).toBe(false);
  expect(preview.design_plan_review.findings.map((finding: { code: string }) => finding.code))
    .toEqual(['duplicate_planned_room', 'missing_planned_doorway', 'wrong_planned_stair_landings']);
  expect((await call('save_workspace_build', { ...input, preview_token: preview.preview_token })).error.code).toBe('workspace_not_ready');
});

test('planned homes save the approved draft with honest review status when the native renderer is unavailable', async () => {
  const call = async (name: string, args: object) => value(await rpc('tools/call', { name, arguments: args }));
  const input = { name: 'Planned home', request_id: '00000000-0000-4000-8000-000000000804',
    build_json: JSON.stringify({
      design_plan: { source: 'text', observations: [], assumptions: [],
        rooms: [{ floor_id: 'ground', room_id: 'room', purpose: 'Living room' }], connections: [], stairs: [] },
      batches: [[{ op: 'add_room', floor_id: 'ground', ref: 'room', label: 'Living room', x: 0, z: 0, width: 6, depth: 6 },
        { op: 'add_opening', floor_id: 'ground', ref: 'entry', room_id: 'room', type: 'door', wall: 'south', position: 3, width: 1, height: 2.1, variant: 'door-swing-single' }]],
      requested_routes: [{ label: 'Across room', floor_id: 'ground', from: { x: 1, z: 1 }, to: { x: 5, z: 5 } }],
    }) };
  const preview = await call('preview_workspace_build', input);
  expect(preview.ready).toBe(true);
  expect(preview.next_action.tool).toBe('save_workspace_build');
  expect(preview.readiness).toMatchObject({ geometry_valid: true, design_plan_met: true, circulation_verified: true, native_visual_review: 'unavailable' });
  expect(preview.visual_review_token).toBeUndefined();
  const saved = await call('save_workspace_build', { ...input, preview_token: preview.preview_token });
  expect(saved).toMatchObject({ ok: true, project_id: expect.any(String), revision: expect.any(String), readiness: { native_visual_review: 'unavailable' } });
  expect(await call('save_workspace_build', { ...input, preview_token: preview.preview_token })).toMatchObject({ replayed: true, project_id: saved.project_id, revision: saved.revision });
});

test('new concepts vary and explicit seeds reproduce furniture and finishes over HTTP', async () => {
  const plan = async (variation_seed?: string) => value(await rpc('tools/call', { name: 'plan_workspace_design',
    arguments: {source: 'text', style: 'Scandi', variation_seed} })).design_options;
  const first = await plan();
  expect(first.variation_seed).not.toBe((await plan()).variation_seed);
  expect(await plan(first.variation_seed)).toEqual(first);
  expect(first.furniture.wardrobes).toHaveLength(2);
  expect(first.furniture.armchairs).toHaveLength(2);
  expect(first.furniture.styling).toContain('studio_decor_frame');
  expect(first.materials.dry).toEqual(['wood']);
});

test('edit event discovery is advertised and rejects malformed subscription requests', async () => {
  const previous = process.env.MCP_EVENTS_ENABLED;
  process.env.MCP_EVENTS_ENABLED = 'true';
  try {
    const init = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    expect(init.body.result.capabilities.events).toEqual({});
    const list = await rpc('events/list', {});
    expect(list.body.result.events).toEqual([expect.objectContaining({ name: 'roomsketch.ai_edit_requested' })]);
    const invalid = await rpc('events/subscribe', { name: 'roomsketch.ai_edit_requested' });
    expect(invalid.body.error.code).toBe(-32602);
  } finally {
    if (previous === undefined) delete process.env.MCP_EVENTS_ENABLED;
    else process.env.MCP_EVENTS_ENABLED = previous;
  }
});

test('planning, drawing and saving use one canonical project address', async () => {
  const id = '00000000-0000-4000-8000-000000000915';
  const enabled = jest.spyOn(activity, 'liveAgentEnabled').mockReturnValue(true);
  const begin = jest.spyOn(activity, 'beginBuildRun').mockResolvedValue({
    id, emit: async () => {}, bindSave: async () => {}, completedBatch: async () => {},
  });
  try {
    const call = async (name: string, args: object) => value(await rpc('tools/call', { name, arguments: args }));
    const plan = await call('plan_workspace_design', {source:'text'});
    expect(new URL(plan.watch_url).pathname).toBe('/projects/'+id);
    const input = {name:'Live studio',request_id:plan.build_request_id,build_json:JSON.stringify({batches:[[
      {op:'add_room',floor_id:'ground',ref:'studio',label:'Studio',x:0,z:0,width:6,depth:5},
      {op:'add_opening',floor_id:'ground',ref:'entry',room_id:'studio',type:'door',wall:'south',position:2,width:1,height:2.1},
    ]]})};
    const preview = await call('preview_workspace_build',{...input,preview_view:'none'});
    expect(preview.watch_url).toBe(plan.watch_url);
    const saved = await call('save_workspace_build',{...input,preview_token:preview.preview_token});
    expect(saved.project_id).toBe(id);
    expect(saved.editor_url).toBe(plan.watch_url);
    const existing = await call('get_project',{project_id:id});
    expect(existing.watch_url).toBe(saved.editor_url);
  } finally {begin.mockRestore();enabled.mockRestore();}
});
