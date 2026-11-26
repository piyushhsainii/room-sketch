import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { emptyDocument } from '../document';
import { PREVIEW_VIEWS, renderSchematic } from '../preview-geometry';
import { rasterPreviewEnabled, registerRasterPreviewTool, renderRasterPreviews } from '../raster-preview';
import { verifyDesign } from '../verification';

function fixture() {
  const document = emptyDocument();
  const floor = document.projectFloorPlan.floors[0];
  floor.state.rooms.push({ id: 'game', label: 'Gaming Room', x: 10, z: 15, width: 6, depth: 4 });
  floor.state.furniture.push({ id: 'desk', type: 'gaming_desk', x: 12, z: 16, rotation: 0, scale: 1 });
  floor.state.lights.push({ id: 'strip', type: 'shelf_strip', x: 12, z: 16, heightOffset: .7, color: '#9859ff', intensity: 3, castShadow: false, scale: 1 });
  floor.state.savedViews.push({ id: 'saved', label: 'Desk', position: [10, 5, 10], target: [12, 1, 16] });
  document.sceneConfig.rooms.push({ roomId: 'game', floorMaterial: 'tile-ceramic', wallMaterial: 'paint' });
  return { document, floor };
}

test('produces valid model-readable PNGs within the response budget with deterministic framing', async () => {
  const { document } = fixture();
  const started = performance.now();
  const options = { views: ['plan_2d', 'iso_3d', 'front', 'cutaway'] as const, size: 400 };
  const result = await renderRasterPreviews(document, { ...options, views: [...options.views] });
  expect(result.data.warnings).toEqual([]);
  expect(result.images).toHaveLength(4);
  for (const [index, image] of result.images.entries()) {
    expect(image.mimeType).toBe('image/png');
    expect(image.data.length).toBeLessThan(500 * 1024);
    const png = Buffer.from(image.data, 'base64');
    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(png.readUInt32BE(16)).toBe(400);
    expect(png.readUInt32BE(20)).toBe(300);
    expect(result.data.views[index].content_index).toBe(index + 1);
  }
  const repeat = await renderRasterPreviews(document, { views: ['cutaway'], size: 400 });
  expect(repeat.images[0].data).toBe(result.images[3].data);
  expect(performance.now() - started).toBeLessThan(8000);
}, 10000);

test('offers deterministic distinct schematic views and validates named cameras', async () => {
  const { document, floor } = fixture();
  const drawings = PREVIEW_VIEWS.filter(view => view !== 'plan_2d').map(view => renderSchematic(document, floor, view, undefined, 'Desk').svg);
  expect(new Set(drawings).size).toBe(drawings.length);
  expect(drawings.every(svg => svg.startsWith('<svg'))).toBe(true);
  expect(await renderRasterPreviews(document, { views: ['named_camera'], camera: 'saved', size: 320 })).toMatchObject({
    data: { render_kind: 'schematic', views: [{ view: 'named_camera', width: 320 }] },
  });
  await expect(renderRasterPreviews(document, { views: ['named_camera'], camera: 'absent' })).rejects.toThrow('Named view was not found');
  await expect(renderRasterPreviews(document, { views: ['plan_2d'], floor: 'absent' })).rejects.toThrow('Floor not found');
});

test('returns an SVG fallback when native rasterization fails', async () => {
  const { document } = fixture();
  const failure = async () => { throw new Error('Rasterizer unavailable'); };
  const result = await renderRasterPreviews(document, { views: ['top_down'] }, failure);
  expect(result.images).toEqual([]);
  expect(result.data.views[0].fallback).toMatchObject({ mime_type: 'image/svg+xml', svg: expect.stringContaining('<svg') });
  expect(result.data.warnings).toHaveLength(1);
});

test('keeps verification on the same material, lighting and requirement data', () => {
  const { document, floor } = fixture();
  const result = verifyDesign(document, [{ item: 'white floor tiles', status: 'placed', detail: 'present' },
    { item: 'prototype', status: 'needs_custom', detail: 'approval required' }]);
  expect(result.bare_surface_count).toBe(4);
  expect(result.lighting).toMatchObject({ covered_zones: 1, total_zones: 1, zones: [{ id: 'game', floor_id: floor.id, active_fixtures: 1 }] });
  expect(result.requirements).toEqual({ placed: 1, approximated: 0, needs_custom: 1, unsupported: 0, total: 2 });
  expect(result.issues).toEqual(expect.arrayContaining([expect.objectContaining({ rule: 'bare_surfaces', entity_ids: ['game'] })]));
});

test('exposes a standard MCP image block to the SDK client', async () => {
  const { document } = fixture();
  const server = new McpServer({ name: 'render-test', version: '1.0.0' });
  const client = new Client({ name: 'test', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const original = process.env.MCP_RENDER_PREVIEW;
  process.env.MCP_RENDER_PREVIEW = 'true';
  try {
    registerRasterPreviewTool(server, { get: async () => ({ document, name: 'Gaming Room' }),
      plan: async () => ({ features: new Set(['fullMaterials']) }) });
  }
  finally {
    if (original === undefined) delete process.env.MCP_RENDER_PREVIEW;
    else process.env.MCP_RENDER_PREVIEW = original;
  }
  expect(rasterPreviewEnabled(undefined, 'production')).toBe(false);
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    const { tools } = await client.listTools();
    expect(tools[0].annotations).toMatchObject({ readOnlyHint: true });
    const input = { project_id: '00000000-0000-4000-8000-000000000001', views: ['plan_2d'], size: 320 };
    const result = await client.callTool({ name: 'render_preview', arguments: input });
    expect(result.content).toEqual([expect.objectContaining({ type: 'text' }), expect.objectContaining({ type: 'image', mimeType: 'image/png' })]);
    const draft = await client.callTool({ name: 'render_preview', arguments: { ...input, base_revision: null,
      operations: [{ op: 'place_furniture', floor_id: document.projectFloorPlan.activeFloorId, ref: 'rug',
        asset_id: 'gaming_rug_rect', x: 12, z: 17, rug_finish: 'rug-leather' }] } });
    expect(draft.structuredContent).toMatchObject({ result: { snapshot: 'draft', base_revision: null } });
    expect(draft.content).toEqual([expect.objectContaining({ type: 'text' }), expect.objectContaining({ type: 'image', mimeType: 'image/png' })]);
    expect(draft.content).not.toEqual(result.content);
    expect(document.projectFloorPlan.floors[0].state.furniture).toHaveLength(1);
    const stale = await client.callTool({ name: 'render_preview', arguments: { ...input, base_revision: input.project_id } });
    expect(stale.isError).toBe(true);
    expect(stale.structuredContent).toMatchObject({ result: { error: { code: 'revision_conflict' } } });
  } finally {
    await client.close();
    await server.close();
  }
});
