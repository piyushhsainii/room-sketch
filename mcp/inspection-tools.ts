import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { DesignDocument } from './document';
import { toolFailure, toolResult } from './tool-response';
import { checkLayout, getRoomSummary, getScene, LAYOUT_RULES, SCENE_FIELDS } from './scene-inspection';
import { projectIdSchema } from './schemas';
import { planError } from './service';
import { defaults } from '@/components/workspace/lib/design-geometry';
import { proposeMove, reviewFloor } from '@/components/workspace/lib/design-review';
import { McpToolError } from './errors';
import { reviewWorkspace } from './workspace-review';

const point = z.object({ x: z.number().finite(), z: z.number().finite() });
const gap = z.number().min(.1).max(3);
const designReview = z.object({
  width: z.number().min(.4).max(2).default(.8), from: point.optional(), to: point.optional(),
  targets: z.object({ storage: gap, kitchen: gap, bed: gap, chair: gap, sofa: gap }).partial().optional(),
  suggest_issue: z.number().int().min(0).optional(), offset: z.number().int().min(0).default(0),
}).optional();

const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const floor = z.string().min(1).max(200).optional().describe('Floor ID from get_project. Omit to inspect every floor.');
const safe = <T,>(run: (args: T) => Promise<unknown>) => async (args: T) => {
  try { return toolResult(await run(args)); }
  catch (error) { return toolFailure(planError(error)); }
};

export function inspectionToolsEnabled(flag = process.env.MCP_SCENE_INSPECTION, environment = process.env.NODE_ENV) {
  return flag === undefined ? environment !== 'production' : flag === 'true';
}

export function registerInspectionTools(server: McpServer, service: {
  get(projectId: string): Promise<{ document: DesignDocument }>;
}) {
  server.registerTool('review_workspace', {
    description: 'Review a saved workspace for readiness. Returns blocking findings, measured evidence, suggestions, and previewable repair operations where available.',
    inputSchema: { project_id: projectIdSchema, floor, cursor: z.number().int().min(0).optional(), limit: z.number().int().min(1).max(100).optional() }, annotations,
  }, safe(async ({ project_id, ...options }) => reviewWorkspace((await service.get(project_id)).document, options)));
  if (!inspectionToolsEnabled()) return;
  server.registerTool('get_scene', {
    description: 'Read compact positions, sizes, and finishes from a saved project. Use fields to select entity families and pass next_cursor to continue reading the same revision.',
    inputSchema: { project_id: projectIdSchema, floor, fields: z.array(z.enum(SCENE_FIELDS)).min(1).max(SCENE_FIELDS.length).optional(),
      cursor: z.string().max(2048).optional(), limit: z.number().int().min(1).max(100).optional() },
    annotations,
  }, safe(async ({ project_id, ...options }) => getScene((await service.get(project_id)).document, options)));
  server.registerTool('get_room_summary', {
    description: 'Inspect one saved room, its fixtures, finishes, openings, available wall spans, and estimated free floor area. Supply the project and room IDs from get_project or get_scene.',
    inputSchema: { project_id: projectIdSchema, room_id: z.string().min(1).max(200), floor },
    annotations,
  }, safe(async ({ project_id, room_id, floor }) => getRoomSummary((await service.get(project_id)).document, room_id, floor)));
  server.registerTool('check_layout', {
    description: 'Check saved geometry and finishes. Pass design_review with floor for sampled circulation, bottlenecks and furniture access in metres. Optional from/to points and zero-based suggest_issue return advisory results for preview.',
    inputSchema: { project_id: projectIdSchema, floor,
      design_review: designReview,
      rules: z.array(z.enum(LAYOUT_RULES)).min(1).max(LAYOUT_RULES.length).optional() },
    annotations,
  }, safe(async ({ project_id, design_review, ...options }) => {
    const { document } = await service.get(project_id);
    const layout = checkLayout(document, options);
    if (!design_review) return layout;
    const floors = document.projectFloorPlan.floors;
    const floor = floors.find(f => f.id === (options.floor ?? document.projectFloorPlan.activeFloorId));
    if (!floor) throw new McpToolError('not_found', 'Floor not found.');
    const request = { ...design_review, floorId: floor.id,
      incoming: floors.flatMap(f => f.state.stairs.filter(s => s.toLevel === floor.id)) };
    const review = reviewFloor(floor.state, request);
    const { offset, suggest_issue } = design_review;
    const proposal = suggest_issue === undefined ? undefined : proposeMove(floor.state, request, review, suggest_issue);
    return { ...layout, design_review: {
      floor_id: floor.id, width_m: request.width, targets_m: { ...defaults, ...request.targets },
      method: 'sampled_widest_path', resolution_m: review.field?.step, width_cap_m: 2,
      start: review.start, note: review.note, total_issues: review.issues.length,
      issues: review.issues.slice(offset, offset + 50).map((issue, i) => ({ ...issue, index: offset + i })),
      next_offset: offset + 50 < review.issues.length ? offset + 50 : null,
      routes: review.routes.slice(0, 100).map(({ path, ...route }) => ({ ...route,
        ...(route.id === 'custom' && path.length <= 500 ? { path } : {}) })),
      routes_truncated: review.routes.length > 100,
      suggested_move: proposal ? { op: 'move_furniture', floor_id: floor.id, id: proposal.move.id, x: proposal.move.x, z: proposal.move.z } : null,
    } };
  }));
}
