import { applyOperations, emptyDocument } from '../document';
import { editorReviewConfig, editorReviewTimeout, renderEditorReview } from '../editor-review-render';

test('complex review timeout is configurable but bounded', () => {
  const previous = process.env.MCP_WEBGL_REVIEW_TIMEOUT_MS;
  try {
    delete process.env.MCP_WEBGL_REVIEW_TIMEOUT_MS;
    expect(editorReviewTimeout()).toBe(21_000);
    process.env.MCP_WEBGL_REVIEW_TIMEOUT_MS = '60000';
    expect(editorReviewTimeout()).toBe(60_000);
    process.env.MCP_WEBGL_REVIEW_TIMEOUT_MS = '900000';
    expect(editorReviewTimeout()).toBe(60_000);
    process.env.MCP_WEBGL_REVIEW_TIMEOUT_MS = '1';
    expect(editorReviewTimeout()).toBe(5_000);
    process.env.MCP_WEBGL_REVIEW_TIMEOUT_MS = 'invalid';
    expect(editorReviewTimeout()).toBe(21_000);
  } finally {
    if (previous === undefined) delete process.env.MCP_WEBGL_REVIEW_TIMEOUT_MS;
    else process.env.MCP_WEBGL_REVIEW_TIMEOUT_MS = previous;
  }
});

test('the WebGL capability requires an explicit flag and a trusted-origin browser endpoint', () => {
  const previous = { ...process.env };
  try {
    delete process.env.MCP_WEBGL_REVIEW;
    process.env.MCP_WEBGL_APP_ORIGIN = 'https://test.example';
    process.env.MCP_WEBGL_BROWSER_WS = 'wss://browser.example/devtools/browser/private';
    expect(editorReviewConfig()).toBeUndefined();
    process.env.MCP_WEBGL_REVIEW = 'true';
    expect(editorReviewConfig()?.origin).toBe('https://test.example');
    process.env.MCP_WEBGL_BROWSER_WS = 'ws://browser.example/devtools/browser/private';
    expect(editorReviewConfig()).toBeUndefined();
  } finally {
    for (const name of ['MCP_WEBGL_REVIEW', 'MCP_WEBGL_APP_ORIGIN', 'MCP_WEBGL_BROWSER_WS']) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});

const chromium = process.env.ROOMSKETCH_TEST_WEBGL === 'true' ? test : test.skip;
chromium('captures the staged model through the actual editor Canvas', async () => {
  const source = emptyDocument();
  const floor = source.projectFloorPlan.activeFloorId;
  const { document } = applyOperations(source, [
    { op: 'add_room', floor_id: floor, ref: 'living', label: 'Living room', x: 0, z: 0, width: 6, depth: 5 },
    { op: 'place_furniture', floor_id: floor, ref: 'sofa', asset_id: 'sofa', x: 2.5, z: 2.5, rotation: 0 },
  ], true);
  const result = await renderEditorReview(document, floor, ['cutaway', 'exterior', 'eye_level']);
  expect(result.evidence.map(view => view.view)).toEqual(['cutaway', 'exterior', 'eye_level']);
  const buffers = result.images.map(image => Buffer.from(image.data, 'base64'));
  if (process.env.ROOMSKETCH_CAPTURE_FIXTURE === 'true') {
    const { mkdir, writeFile } = await import('node:fs/promises');
    await mkdir('artifacts/review-fixture', { recursive: true });
    for (const [index, buffer] of buffers.entries()) {
      await writeFile('artifacts/review-fixture/' + result.evidence[index].view + '.jpg', buffer);
    }
  }
  expect(new Set(result.images.map(image => image.data)).size).toBe(3);
  for (const buffer of buffers) {
    expect(buffer.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    expect(buffer.length).toBeGreaterThan(5_000);
  }
}, 25_000);
