import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { DesignDocument } from './document';
import { toolFailure, toolResult } from './tool-response';
import { checkLayout, getRoomSummary, getScene, LAYOUT_RULES, SCENE_FIELDS } from './scene-inspection';
import { projectIdSchema } from './schemas';
import { planError } from './service';
import { reviewWorkspace } from './workspace-review';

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
    description: 'Check saved geometry and finishes with heuristic layout rules. Use after applying a change to review clearances, overlapping furniture, missing lights and other design issues.',
    inputSchema: { project_id: projectIdSchema, floor,
      rules: z.array(z.enum(LAYOUT_RULES)).min(1).max(LAYOUT_RULES.length).optional() },
    annotations,
  }, safe(async ({ project_id, ...options }) => checkLayout((await service.get(project_id)).document, options)));
}
