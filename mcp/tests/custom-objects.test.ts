import { compileCustomSpec, customObjectPreview, readCustomProposal, signCustomProposal, type CustomSpec } from '../custom-object-spec';

const spec: CustomSpec = { name: 'Display plinth', intent: 'Show a ceramic collection', units: 'm', dimensions: { w: 1.2, d: .6, h: 1.05 }, parts: [
  { shape: 'box', position: [1, .05, 0], size: [1, .1, .6], color: '#ABCDEF' },
  { shape: 'cylinder', position: [1, .55, 0], size: [.5, .9, .5], finish: 'metal' },
] };
const actor = { user_id: '00000000-0000-4000-8000-000000000001', token_id: '00000000-0000-4000-8000-000000000002', project_id: '00000000-0000-4000-8000-000000000003' };
const clock = 200_000;

test('compiles self-contained deterministic GLB with requested dimensions and the bottom origin', () => {
  const first = compileCustomSpec(spec);
  expect(compileCustomSpec(spec)).toEqual(first);
  expect(first.binary.subarray(0, 4).toString()).toBe('glTF');
  expect(first.triangleCount).toBe(108);
  const manifest = JSON.parse(first.binary.toString('utf8', 20, 20 + first.binary.readUInt32LE(12)));
  expect(manifest.nodes[0].translation[0]).toBeCloseTo(0);
  expect(manifest.nodes[0].translation[1] - manifest.nodes[0].scale[1] / 2).toBeCloseTo(0);
  expect(manifest.nodes[0].scale[0]).toBeCloseTo(spec.dimensions.w);
  expect(manifest.buffers[0].uri).toBeUndefined();
  expect(customObjectPreview(spec)).toContain('fill="#ABCDEF"');
});

test('rejects foreign units, too many parts, outlying bounds and arbitrary fields', () => {
  expect(() => compileCustomSpec({ ...spec, units: 'in' } as unknown as CustomSpec)).toThrow();
  expect(() => compileCustomSpec({ ...spec, parts: Array(33).fill(spec.parts[0]) })).toThrow();
  expect(() => compileCustomSpec({ ...spec, parts: [spec.parts[0], { ...spec.parts[1], position: [20, 0, 20] }] })).toThrow('ten metres');
  expect(() => compileCustomSpec({ ...spec, external: 'https://example.test/model.glb' } as CustomSpec)).toThrow();
});

test('binds the exact proposal to its actor, project, expiry and spec', () => {
  const previous = process.env.MCP_CUSTOM_PROPOSAL_SECRET;
  process.env.MCP_CUSTOM_PROPOSAL_SECRET = 'a-long-fixture-secret-for-jest-only';
  try {
    const { proposal_id, proposal } = signCustomProposal({ ...actor, spec }, clock);
    expect(readCustomProposal(proposal_id, clock)).toEqual(proposal);
    expect(proposal).toMatchObject({ ...actor, spec });
    const [body, tag] = proposal_id.split('.');
    const tampered = Buffer.from(JSON.stringify({ ...proposal, spec: { ...spec, name: 'Substituted object' } })).toString('base64url');
    expect(() => readCustomProposal(`${tampered}.${tag}`, clock)).toThrow('invalid');
    expect(() => readCustomProposal(`${body}.${'A'.repeat(43)}`, clock)).toThrow('invalid');
    expect(() => readCustomProposal(proposal_id, clock + 15 * 60 * 1_000)).toThrow('expired');
  } finally {
    if (previous === undefined) delete process.env.MCP_CUSTOM_PROPOSAL_SECRET;
    else process.env.MCP_CUSTOM_PROPOSAL_SECRET = previous;
  }
});
