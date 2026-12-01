import type { FloorPlanState } from '@/components/workspace/lib/constants';
import type { ProjectFloorPlan } from '@/components/workspace/lib/floor-data';

type PreviewProject = {
  id: string;
  updated_at?: string | null;
  thumbnail_url?: string | null;
  render_url?: string | null;
  floorplan_url?: string | null;
  floorplan_editor_state?: {
    revision?: string | null;
    projectFloorPlan?: ProjectFloorPlan;
    floorPlanState?: FloorPlanState;
  } | null;
};

export function hasFloorContent(state: FloorPlanState) {
  return [state.rooms, state.closedShapes, state.lineSegments, state.furniture,
    state.stairs, state.outdoorObjects].some(items => items?.length > 0);
}

export function isWorkspaceDraft(project: PreviewProject) {
  const saved = project.floorplan_editor_state;
  const floors = saved?.projectFloorPlan?.floors;
  if (floors) return !floors.some(floor => hasFloorContent(floor.state));
  return saved?.floorPlanState ? !hasFloorContent(saved.floorPlanState) : false;
}

export function projectPreviewUrl(project: PreviewProject) {
  const saved = project.floorplan_editor_state;
  if (!saved) return project.thumbnail_url || project.render_url || project.floorplan_url ||
    `/api/projects/${project.id}/snapshot?v=${encodeURIComponent(project.updated_at ?? '')}`;
  // A captured image belongs to one revision. Legacy/unversioned images may
  // show an upload or an older layout, so regenerate those from saved geometry.
  const revision = saved.revision;
  if (revision && project.thumbnail_url?.includes(`/${project.id}/${revision}/`)) return project.thumbnail_url;
  return `/api/projects/${project.id}/snapshot?v=${encodeURIComponent(revision ?? project.updated_at ?? '')}`;
}
