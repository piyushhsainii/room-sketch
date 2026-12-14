import { applyOperations } from '../document';
import { completeDesign } from '../design-completion';
import { designOptions } from '../design-options';
import { materialCatalog } from '../catalog';
import { stylingReview } from '../styling-review';
import { emptyDocument } from '../document';

test('varied concepts use accessible, domain-compatible finishes', () => {
  const options = Array.from({length: 24}, (_, i) => designOptions(String(i), '', true));
  const catalog = materialCatalog(true, true);
  for (const {materials} of options) {
    for (const [role, ids] of Object.entries(materials)) {
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) expect(catalog.find(m => m.id === id)?.domains)
        .toContain(['walls','exterior'].includes(role) ? 'wall' : 'floor');
    }
  }
  expect(new Set(options.map(o => o.materials.dry[0])).size).toBeGreaterThan(2);
  expect(new Set(options.map(o => o.materials.exterior[0])).size).toBeGreaterThan(2);
  expect(new Set(options.map(o => o.layout_idea)).size).toBeGreaterThan(1);
});

test('sparse homes receive room-specific styling advice without editing the draft', () => {
  const doc = emptyDocument();
  const state = doc.projectFloorPlan.floors[0].state;
  state.rooms = ['Bedroom','Living and dining'].map((label,i) => ({
    id: String(i), x: i*5, z: 0, width: 5, depth: 4, label,
  })) as typeof state.rooms;
  const review = stylingReview(doc);
  expect(review[0].consider).toContain('wardrobe or connected closet');
  expect(review[1].consider).toEqual(expect.arrayContaining(['coffee table','area rug','dining table']));
  expect(state.furniture).toHaveLength(0);
});

test('the same Scandi brief varies actual finishes across seeds and preserves an explicit floor', () => {
  const source = emptyDocument();
  const floor_id = source.projectFloorPlan.activeFloorId;
  const {document} = applyOperations(source, [
    {op:'add_room', floor_id, ref:'bed', label:'Bedroom', x:0, z:0, width:5, depth:4},
  ],true);
  const results = Array.from({length:12}, (_, i) => {
    const draft = structuredClone(document);
    const brief = {brief:'Scandi home', style:'Scandi', variation_seed:String(i)};
    completeDesign(draft, brief, true);
    const room = draft.sceneConfig.rooms[0];
    const pair = [room.floorMaterial, room.exteriorWallMaterial];
    room.floorMaterial = 'concrete';
    completeDesign(draft, brief, true);
    expect(room.floorMaterial).toBe('concrete');
    return pair;
  });
  for (const index of [0,1]) expect(new Set(results.map(pair => pair[index])).size).toBeGreaterThan(1);
});
