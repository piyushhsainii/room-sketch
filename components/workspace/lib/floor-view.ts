import type { Floor, ProjectFloorPlan } from "./floor-data";

export function getFloorViewCandidates(
  floors: Floor[],
  activeFloor: Floor | undefined,
  viewMode: ProjectFloorPlan["viewMode"],
): Floor[] {
  if (viewMode === "single") return activeFloor ? [activeFloor] : [];
  if (viewMode === "stacked-full") return floors;
  return activeFloor ? floors.filter(floor => floor.order <= activeFloor.order) : [];
}

export function getPreviewFloors(
  floors: Floor[],
  activeFloor: Floor | undefined,
  viewMode: ProjectFloorPlan["viewMode"],
): Floor[] {
  if (viewMode === "single") return activeFloor ? [activeFloor] : [];
  return getFloorViewCandidates(floors, activeFloor, viewMode).filter(floor => floor.visible);
}

export function getInspectionFloors(
  candidates: Floor[],
  activeFloor: Floor | undefined,
  isolated: boolean,
  overrides: Partial<Record<string, boolean>>,
): Floor[] {
  if (isolated) return activeFloor ? [activeFloor] : [];
  const visible = candidates.filter(floor => overrides[floor.id] ?? (floor.visible || floor.id === activeFloor?.id));
  return visible.length || !activeFloor ? visible : [activeFloor];
}
