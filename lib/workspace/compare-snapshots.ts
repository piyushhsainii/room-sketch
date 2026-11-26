import type { EditorSnapshot } from './editor-drafts';
import type { RevisionSummary } from './revision-types';

export function compareSnapshots(before: EditorSnapshot, after: EditorSnapshot): RevisionSummary {
  const entities = (snapshot: EditorSnapshot) => {
    const entries: [string, { floor_id: string; kind: string; id: string; value: unknown }][] = [];
    for (const floor of snapshot.projectFloorPlan.floors) {
      entries.push([`${floor.id}/floor`, { floor_id: floor.id, kind: 'floor', id: floor.id,
        value: { label: floor.label, elevation: floor.elevation, order: floor.order, height: floor.state.roomHeight } }]);
      for (const kind of ['rooms', 'furniture', 'openings', 'lights', 'lineNodes', 'lineSegments', 'closedShapes', 'wallDecor', 'outdoorObjects', 'stairs'] as const) {
        for (const entity of floor.state[kind] ?? []) entries.push([`${floor.id}/${kind}/${entity.id}`,
          { floor_id: floor.id, kind, id: entity.id, value: entity }]);
      }
    }
    entries.push(['scene', { floor_id: '', kind: 'scene', id: '', value: snapshot.sceneConfig }]);
    entries.push(['roof', { floor_id: '', kind: 'roof', id: '', value: snapshot.projectFloorPlan.roof }]);
    return new Map(entries);
  };
  const old = entities(before), next = entities(after);
  const summary: RevisionSummary = { entities: [], counts: { added: 0, modified: 0, removed: 0 }, more: false };
  for (const key of new Set([...old.keys(), ...next.keys()])) {
    const a = old.get(key), b = next.get(key);
    if (a && b && JSON.stringify(a.value) === JSON.stringify(b.value)) continue;
    const action = !a ? 'added' : !b ? 'removed' : 'modified';
    summary.counts[action]++;
    const entity = b ?? a!;
    if (summary.entities.length < 100) summary.entities.push({ floor_id: entity.floor_id, kind: entity.kind, id: entity.id, action });
    else summary.more = true;
  }
  return summary;
}
