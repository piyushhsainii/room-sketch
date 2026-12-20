import { emptyDocument, applyOperations } from '../document';
import { stairPreview } from '../stair-preview';
import { operationsSchema } from '../schemas';
import { stairTypes, railingStyles } from '../stair-schema';
import { searchCatalog } from '../catalog-search';
import { parseDocument } from '../document-schema';
import { stairLandings } from '../stairs';
import { STAIRS_TYPE_GROUP, RAILING_STYLE_LABELS } from '@/components/workspace/lib/stairs-constants';

function fixture() {
  const start = emptyDocument(), ground = start.projectFloorPlan.activeFloorId;
  const result = applyOperations(start, [
    { op: 'add_room', floor_id: ground, ref: 'hall', label: 'Hall', x: 0, z: 0, width: 14, depth: 14 },
    { op: 'add_floor', ref: 'upper', label: 'Upper', height: 2.7 },
    { op: 'add_room', floor_id: 'upper', ref: 'landing', label: 'Landing', x: 0, z: 0, width: 14, depth: 14 },
  ]);
  return { ...result, ground };
}
test.each(stairTypes)('creates, validates and round-trips %s with explicit railing and treads', type => {
  const { document, ground, refs } = fixture();
  const width = type === 'stairs-l' ? 4 : type === 'stairs-straight' || type === 'stairs-ramp' ? 1 : 2.2;
  const depth = type === 'stairs-spiral' || type === 'elevator' ? width : 4;
  const operation = { op: 'add_stair', floor_id: ground, destination_floor_id: refs.upper, ref: 'steps', type,
    x: 4, z: 4, width, depth, rotation: 90,
    railing: { enabled: true, style: 'glass', side: 'right', height: 1, railingWidth: .03 }, tread: { mode: 'closed', thickness: .04 } };
  const saved = applyOperations(document, operationsSchema.parse([operation])).document;
  const stair = parseDocument(saved).projectFloorPlan.floors[0].state.stairs[0];
  expect(stair).toMatchObject({ type, railing: operation.railing, tread: operation.tread, toLevel: refs.upper, rise: 2.7 });
  const { treads, route } = stairPreview(stair, 2.7);
  expect(treads.at(-1)?.top).toBeCloseTo(2.7);
  if (type === 'stairs-u' || type === 'stairs-l') {
    expect(treads.length).toBeGreaterThan(10);
    expect(route[1].x).toBeGreaterThan(route[0].x);
    expect(route[2].z).toBeLessThan(route[1].z);
    if (type === 'stairs-u') expect(route[3].x).toBeCloseTo(route[0].x);
  }
  if (type === 'stairs-spiral') {
    expect(treads[0].outline).toHaveLength(5);
    expect(route.length).toBeGreaterThan(8);
  }
});
test.each(railingStyles)('updates %s railings and geometry in place', style => {
  const { document, ground, refs } = fixture();
  const added = applyOperations(document, [{ op: 'add_stair', floor_id: ground, destination_floor_id: refs.upper, ref: 'stairs', x: 4, z: 4, width: 1, depth: 4, rotation: 0 }]);
  const result = applyOperations(added.document, operationsSchema.parse([{ op: 'update_stair', floor_id: ground, id: added.refs.stairs,
    rotation: 180, railing: { enabled: true, side: 'left', style, height: .95,
      perFlight: [{ flightIndex: 0, right: { enabled: false, style, height: .9 } }] }, tread: { mode: 'closed', thickness: .04 } }]));
  expect(result.document.projectFloorPlan.floors[0].state.stairs[0]).toMatchObject({ id: added.refs.stairs, rotation: Math.PI, railing: { style, side: 'left' } });
});
test('catalog exposes every editor stair and railing type', () => {
  expect(new Set(stairTypes)).toEqual(new Set(Object.keys(STAIRS_TYPE_GROUP)));
  expect(new Set(railingStyles)).toEqual(new Set(Object.keys(RAILING_STYLE_LABELS)));
  expect(searchCatalog({ kind: 'stairs', query: '', limit: 50 }, true).entries.map(e => e.id)).toEqual([...stairTypes]);
  expect(searchCatalog({ kind: 'stair_railings', query: '', limit: 50 }, true).entries.map(e => e.id)).toEqual([...railingStyles]);
});
test('rejects cramped turning stairs and invalid nested railing config', () => {
  const { document, ground, refs } = fixture();
  expect(() => applyOperations(document, operationsSchema.parse([{ op: 'add_stair', floor_id: ground, destination_floor_id: refs.upper,
    ref: 'bad', type: 'stairs-u', x: 4, z: 4, width: 1, depth: 4 }]))).toThrow('two flights');
  expect(operationsSchema.safeParse([{ op: 'update_stair', floor_id: ground, id: 'x', railing: { enabled: true, side: 'left', style: 'unknown', height: .9 } }]).success).toBe(false);
});
test('straight stair approaches follow the rendered heading', () => {
  const source = { id: 's', type: 'stairs-straight' as const, x: 5.12, z: 1, width: .85, depth: 3.8, rotation: Math.PI };
  const { entry, exit } = stairLandings(source);
  expect(entry.z).toBeCloseTo(5);
  expect(exit.z).toBeCloseTo(.8);
});
