import { MATERIAL_REGISTRY } from '@/components/workspace/lib/constants';
import type { DesignDocument } from './document';
import type { Requirement } from './design-requirements';
import { checkLayout, roomFinishes, roomLights, zones } from './scene-inspection';

export function verifyDesign(document: DesignDocument, requirements: readonly Requirement[]) {
  const layout = checkLayout(document);
  const unmet = { needs_custom: 0, unsupported: 0 };
  const coverage = { placed: 0, approximated: 0, ...unmet, total: requirements.length };
  for (const item of requirements) coverage[item.status]++;
  const lighting = { covered_zones: 0, total_zones: 0, zones: [] as { id: string; floor_id: string; active_fixtures: number }[] };
  let bareSurfaceCount = 0;
  const untextured = (id: string) => !Object.hasOwn(MATERIAL_REGISTRY, id) || !MATERIAL_REGISTRY[id].textureUrl;
  for (const floor of document.projectFloorPlan.floors) {
    for (const zone of zones(floor.state)) {
      const { floor: floorFinish, walls } = roomFinishes(document, zone);
      if (untextured(floorFinish)) bareSurfaceCount++;
      if (zone.rect?.wallType !== 'open') bareSurfaceCount += Object.values(walls).filter(untextured).length;
      const active = roomLights(floor.state, zone).filter(light => light.intensity > 0 && light.mode !== 'music_reactive').length;
      if (active) lighting.covered_zones++;
      lighting.total_zones++;
      if (lighting.zones.length < 80) lighting.zones.push({ id: zone.id, floor_id: floor.id, active_fixtures: active });
    }
  }
  return { issues: layout.issues, issues_truncated: layout.truncated, bare_surface_count: bareSurfaceCount,
    lighting: { ...lighting, truncated: lighting.total_zones > lighting.zones.length }, requirements: coverage };
}
