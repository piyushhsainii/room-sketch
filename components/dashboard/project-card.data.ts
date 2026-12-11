import type { FloorPlanState } from '@/components/workspace/lib/constants';
import type { ProjectFloorPlan } from '@/components/workspace/lib/floor-data';

export interface GalleryProject {
  id: string; name?: string | null; description?: string | null; status?: string | null;
  published?: boolean | null; starred?: boolean; star_count?: number | null;
  thumbnail_url?: string | null; render_url?: string | null; floorplan_url?: string | null;
  updated_at?: string | null; created_at?: string | null; author_name?: string;
  floor_count?: number | null; room_count?: number | null; area_m2?: number | null;
  floorplan_editor_state?: { revision?: string | null; projectFloorPlan?: ProjectFloorPlan; floorPlanState?: FloorPlanState } | null;
}

/** Pure summary: never send the saved editor document to the public gallery. */
export function projectMeasurements(project: GalleryProject) {
  const saved = project.floorplan_editor_state;
  const states = saved?.projectFloorPlan?.floors.map(floor => floor.state) ?? (saved?.floorPlanState ? [saved.floorPlanState] : null);
  if (!states) return { rooms: project.room_count, area: project.area_m2 };
  let rooms = 0, area = 0;
  for (const state of states) {
    for (const room of state.rooms ?? []) {
      if (room.cutout?.enabled) continue;
      rooms++; area += room.width * room.depth;
    }
    const nodes = new Map((state.lineNodes ?? []).map(node => [node.id, node]));
    for (const shape of state.closedShapes ?? []) {
      if (shape.cutout?.enabled) continue;
      const points = shape.nodeIds.map(id => nodes.get(id)).filter(point => point !== undefined);
      if (points.length !== shape.nodeIds.length || points.length < 3) continue;
      const shapeArea = Math.abs(points.reduce((sum, point, index) => {
        const next = points[(index + 1) % points.length];
        return sum + point.x * next.z - next.x * point.z;
      }, 0)) / 2;
      rooms++; area += shapeArea;
    }
  }
  return { rooms, area };
}
export function projectMetrics(project: GalleryProject) {
  const { rooms, area } = projectMeasurements(project);
  return `${rooms == null ? 'Rooms not measured' : `${rooms} ${rooms === 1 ? 'room' : 'rooms'}`} · ${area == null ? 'Area not measured' : `${new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(area)} m²`}`;
}

export function relativeEdited(value: string | null | undefined, now = Date.now()) {
  const timestamp = value ? new Date(value).getTime() : NaN;
  if (!Number.isFinite(timestamp)) return 'Edit date unavailable';
  const seconds = Math.max(0, (now - timestamp) / 1000);
  if (seconds < 60) return 'Edited just now';
  const [unit, divisor] = seconds < 3600 ? ['minute', 60] as const : seconds < 86400 ? ['hour', 3600] as const : seconds < 2592000 ? ['day', 86400] as const : seconds < 31536000 ? ['month', 2592000] as const : ['year', 31536000] as const;
  return `Edited ${new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(-Math.floor(seconds / divisor), unit)}`;
}
