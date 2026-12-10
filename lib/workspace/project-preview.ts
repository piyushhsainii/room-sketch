import type { FloorPlanState } from '@/components/workspace/lib/constants';
import type { ProjectFloorPlan } from '@/components/workspace/lib/floor-data';

type PreviewProject = {
  id: string;
  updated_at?: string | null;
  thumbnail_url?: string | null;
  render_url?: string | null;
  floorplan_url?: string | null;
  floorplan_editor_state?: unknown;
};

type PreviewState = {
  revision?: string | null;
  projectFloorPlan?: ProjectFloorPlan;
  floorPlanState?: FloorPlanState;
};

export function hasFloorContent(state: FloorPlanState) {
  return [state.rooms, state.closedShapes, state.lineSegments, state.furniture,
    state.stairs, state.outdoorObjects].some(items => items?.length > 0);
}

export function isWorkspaceDraft(project: PreviewProject) {
  const saved = project.floorplan_editor_state as PreviewState | null | undefined;
  const floors = saved?.projectFloorPlan?.floors;
  if (floors) return !floors.some(floor => hasFloorContent(floor.state));
  return saved?.floorPlanState ? !hasFloorContent(saved.floorPlanState) : false;
}

export function projectPreviewUrl(project: PreviewProject, access: { token?: string; public?: boolean } = {}) {
  const saved = project.floorplan_editor_state;
  const revision = saved && typeof saved === 'object' && 'revision' in saved && typeof saved.revision === 'string'
    ? saved.revision : project.updated_at ?? '';
  const query = new URLSearchParams();
  if (access.token) query.set('token', access.token);
  else if (access.public) query.set('public', '1');
  query.set('v', revision);
  // One renderer and framing policy for owner cards, public cards and social
  // previews. Camera captures and uploaded thumbnails never override saved plans.
  return `/api/projects/${encodeURIComponent(project.id)}/snapshot?${query}`;
}
