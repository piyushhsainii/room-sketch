import type { DesignDocument } from '@/mcp/document';
import { sanitizeObservedSummary, type ObservedSummary } from './continuity-validation';
import type { RunPhase } from './types';

export const phaseDescriptions: Record<RunPhase, string> = {
 preparing: 'Build request accepted. Preparing the workspace.',
 building: 'Applying the requested changes to a private draft.',
 validating: 'Checking the draft before it can be saved.',
 preview_ready: 'The draft is ready to review. It has not been saved yet.',
 saving: 'Writing the reviewed draft as a private workspace revision.',
 saved: 'Workspace revision saved successfully.',
 needs_attention: 'The request needs attention before work can continue.',
 conflict: 'The saved workspace changed. Read the latest revision and preview again.',
 inactive: 'This session is no longer active.',
};

export function phaseActivitySummary(phase: RunPhase, elapsedMs: number, detail?: ObservedSummary): ObservedSummary {
 return sanitizeObservedSummary({ ...detail, effects: detail?.effects?.length ? detail.effects : [phaseDescriptions[phase]],
  elapsed_ms: Math.min(86_400_000, Math.max(0, Math.round(elapsedMs))) });
}

/** Counts and known operation names only; never serialize tool arguments or geometry. */
export function documentActivitySummary(document: DesignDocument, effects: string[] = []): ObservedSummary {
 const floors = document.projectFloorPlan.floors;
 const sum = (count: (state: typeof floors[number]['state']) => number) => floors.reduce((total, floor) => total + count(floor.state), 0);
 return sanitizeObservedSummary({ effects, safe_arguments: {
  floor_count: floors.length,
  room_count: sum(s => s.rooms.length + (s.closedShapes ?? []).filter(shape => !shape.cutout?.enabled).length),
  opening_count: sum(s => s.openings.length), furniture_count: sum(s => (s.furniture ?? []).length),
  light_count: sum(s => (s.lights ?? []).length), stair_count: sum(s => (s.stairs ?? []).length),
 } });
}

const operationLabels: Record<string, string> = {
 add_room: 'rooms added', add_polygon_room: 'polygon rooms added', add_floor: 'floors added',
 update_room: 'rooms updated', remove_polygon_room: 'polygon rooms removed', repair_outdoor_surface: 'outdoor surfaces repaired',
 add_wall: 'walls added', update_wall: 'walls updated', move_wall_node: 'wall nodes moved',
 add_opening: 'openings added', add_wall_opening: 'wall openings added', update_opening: 'openings updated',
 place_furniture: 'furniture items placed', move_furniture: 'furniture items updated',
 add_stair: 'stairs added', update_stair: 'stairs updated', add_light: 'lights added', update_light: 'lights updated',
 set_room_material: 'room finishes updated', set_roof: 'roof settings updated', place_outdoor: 'outdoor items placed',
 remove_entity: 'items removed', set_lighting_mood: 'lighting moods updated', set_scene_lighting: 'scene lighting updated',
 set_brand_theme: 'brand finishes updated', add_wall_art: 'wall art added', add_brand_sign: 'signs added',
};
export function operationEffects(operations: readonly { op: string }[]): string[] {
 const counts = new Map<string, number>();
 for (const operation of operations) {
  const label = operationLabels[operation.op] ?? 'other changes applied';
  counts.set(label, (counts.get(label) ?? 0) + 1);
 }
 const entries = [...counts].map(([label, count]) => `${label[0].toUpperCase()+label.slice(1)}: ${count}`);
 return entries.length > 6 ? [...entries.slice(0, 5), `${entries.length - 5} other types of changes applied`] : entries;
}

export function failureActivitySummary(error: unknown): ObservedSummary {
 const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
 const descriptions: Record<string,string> = {
  revision_conflict: 'The saved workspace changed. Read its latest revision and preview again.',
  preview_mismatch: 'The proposed changes no longer match the preview. Generate a fresh preview before saving.',
  native_review_required: 'A native visual review is required before this workspace can be saved.',
  workspace_not_ready: 'The draft has unresolved review findings or requirements. Resolve them before saving.',
  invalid_geometry: 'A geometry check failed. Correct the affected layout and preview again.',
  invalid_input: 'The request contains invalid input. Correct the operation fields and retry.',
  unsupported_material: 'A requested finish is unavailable. Choose a supported material and preview again.',
  not_found: 'A referenced project, floor, or object could not be found. Refresh its identifiers and retry.',
  rate_limited: 'The request was rate limited. Wait briefly before retrying.',
 };
 const summary = descriptions[code] ?? 'The request could not finish. Review the tool response before retrying.';
 return sanitizeObservedSummary({ effects: [summary], checks: [{code:'request_result',status:'failed',summary}],
  ...(['revision_conflict','preview_mismatch','rate_limited','invalid_input'].includes(code) ? {error_code:code} : {}) });
}
