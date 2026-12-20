import { emptyDocument, applyOperations } from '../document';
import { buildProjectExport } from '../project-export';
import { renderPreview } from '../preview';
import { signExport, verifyExport } from '../export-signing';

const source = emptyDocument();
const floor_id = source.projectFloorPlan.floors[0].id;
const { document } = applyOperations(source, [
  { op: 'add_room', floor_id, ref: 'room', label: 'Study', x: 1, z: 2, width: 5, depth: 4 },
  { op: 'place_furniture', floor_id, ref: 'desk', asset_id: 'custom_model', x: 3, z: 4, rotation: 90,
    model_parts: [{ shape: 'cylinder', position: [0, 0.4, 0], size: [0.6, 0.8, 0.6], color: '#4e679c' }] },
]);

test('exports portable JSON and recognized PNG, PDF, DXF and GLB files', async () => {
  const [json, png, pdf, dxf, glb] = await Promise.all((['json', 'png', 'pdf', 'dxf', 'glb'] as const)
    .map(format => buildProjectExport(document, 'Test studio', format, floor_id)));
  expect(JSON.parse(json.toString()).projectFloorPlan.floors[0].state.rooms[0].label).toBe('Study');
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(dxf.toString()).toMatch(/SECTION[\r\n]+2[\r\n]+HEADER/);
  expect(glb.subarray(0, 4).toString()).toBe('glTF');
  expect(glb.readUInt32LE(8)).toBe(glb.length);
  const manifest = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  expect(manifest.buffers[0].byteLength).toBeGreaterThan(0);
  expect(manifest.materials.length).toBeGreaterThan(1);
  expect(manifest.nodes).toContainEqual(expect.objectContaining({ translation: [3, 0.4, 4],
    rotation: [0, expect.closeTo(-Math.SQRT1_2), 0, expect.closeTo(Math.SQRT1_2)] }));
});

test('anchored items follow rotated surfaces in both plans and GLB', async () => {
  const doc = emptyDocument(), floor = doc.projectFloorPlan.floors[0];
  floor.state.furniture.push(
    { id: 'host', type: 'desk', x: 3, z: 4, rotation: Math.PI / 2, scale: 1, targetHeight: .8 },
    { id: 'child', type: 'plant', x: 0, z: 0, rotation: -Math.PI / 4, scale: 1, targetHeight: .4,
      indoorAnchor: { kind: 'surface', targetId: 'host', offsetX: .25 } });
  for (const styled of [false, true])
    expect(renderPreview(doc, floor.id, styled)).toContain('rotate(45 3 4.25)');
  const bytes = await buildProjectExport(doc, 'Desk', 'glb', floor.id);
  const manifest = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
  expect(manifest.nodes).toContainEqual(expect.objectContaining({ translation: [3, 1, 4.25],
    rotation: [0, expect.closeTo(-Math.sin(Math.PI/8)), 0, expect.closeTo(Math.cos(Math.PI/8))] }));
});

test('download signatures bind one job and expire with the five minute limit', () => {
  const key = 'unit-test-export-signing-key-at-least-32';
  const token = signExport('job-one', 1000, key);
  expect(verifyExport('job-one', 1000, token, key, 750)).toBe(true);
  expect(verifyExport('job-one', 1000, token, key, 1000)).toBe(false);
  expect(verifyExport('job-one', 1000, token, key, 699)).toBe(false);
  expect(verifyExport('job-two', 1000, token, key, 750)).toBe(false);
});
