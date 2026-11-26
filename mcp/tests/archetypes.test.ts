import { archetypeBrief, archetypes, createRoomOperations, furnishingOperations, getArchetype } from '../archetypes';
import { completeBatchDesign } from '../design-completion';
import { inspectRequirements } from '../design-requirements';
import { applyOperations, emptyDocument } from '../document';
import { renderRasterPreviews } from '../raster-preview';
import { verifyDesign } from '../verification';

describe.each(archetypes)('$label archetype', archetype => {
  test.each([false, true])('validates and keeps requirements visible on full materials %s', async fullMaterials => {
    const source = emptyDocument();
    const floor = source.projectFloorPlan.floors[0];
    const operations = createRoomOperations(archetype, floor.id,
      { x: 0, z: 0, width: archetype.min_width, depth: archetype.min_depth }, fullMaterials);
    const preview = applyOperations(source, operations, fullMaterials);
    completeBatchDesign(preview.document, operations, fullMaterials, { name: archetype.label, brief: archetypeBrief(archetype) });
    const requirements = inspectRequirements(preview.document, undefined, archetype.requirements.map(item => ({ item })));
    expect(requirements.map(entry => entry.item)).toEqual(archetype.requirements);
    const verification = verifyDesign(preview.document, requirements);
    const rendered = await renderRasterPreviews(preview.document, { views: ['plan_2d'], size: 320 });
    expect(rendered.images[0]?.mimeType).toBe('image/png');
    expect(verification.lighting).toMatchObject({ covered_zones: 1, total_zones: 1 });
    expect(preview.diagnostics.filter(issue => issue.severity === 'error')).toEqual([]);
    expect(source.projectFloorPlan.floors[0].state.rooms).toEqual([]);
    if (archetype.id === 'gaming-room') {
      expect(requirements.map(entry => entry.status)).toEqual(['placed', 'placed', 'placed', 'placed']);
      expect(preview.document.projectFloorPlan.styleProfile?.palette.accent).toBe(archetype.palette.accent);
      expect(verification.bare_surface_count).toBe(0);
      expect(verification.issues.filter(issue => issue.severity === 'error')).toEqual([]);
    }
    expect({ requirements: requirements.map(({ item, status }) => ({ item, status })),
      bare_surfaces: verification.bare_surface_count, lighting: verification.lighting.covered_zones,
      layout: verification.issues.map(({ rule, severity }) => ({ rule, severity }))
        .sort((a, b) => a.rule.localeCompare(b.rule) || a.severity.localeCompare(b.severity)),
      palette: preview.document.projectFloorPlan.styleProfile?.palette,
      render: rendered.images[0]?.mimeType,
    }).toMatchSnapshot();
  });
});

test('small rooms and unknown archetypes return explicit errors', () => {
  expect(() => getArchetype('unsupported')).toThrow(expect.objectContaining({ code: 'not_found' }));
  expect(() => furnishingOperations(getArchetype('gaming-room'), { floorId: 'floor', roomId: 'room',
    bounds: { x: 0, z: 0, width: 1, depth: 1 } })).toThrow(expect.objectContaining({ code: 'room_too_small' }));
});
