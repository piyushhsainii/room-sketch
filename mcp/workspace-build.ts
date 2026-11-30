import { z } from 'zod';
import type { DesignDocument } from './document';
import { designBriefSchema } from './design-completion';
import { requestedRequirementsSchema, inspectRequirements } from './design-requirements';
import { McpToolError } from './errors';
import { checkLayout } from './scene-inspection';
import { describeOperationShape, operationNames, operationsSchema } from './schemas';
import { stageDesignPreview } from './stage-preview';
import { reviewWorkspace } from './workspace-review';
import { parseDocument } from './document-schema';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { authorize, type McpPrincipal } from './auth';
import { emptyDocument } from './document';
import { withEntityIds } from './entity-ids';
import { payloadHash } from './payload-hash';
import { signPreview, verifyPreview } from './preview-receipt';
import { projectIdSchema, requestIdSchema, revisionSchema } from './schemas';
import { planError, type ProjectService } from './service';
import { toolFailure, toolOutputSchema, toolResult } from './tool-response';
import { randomUUID } from 'node:crypto';
import { rasterPreviewEnabled, renderRasterPreviews } from './raster-preview';
import { editorReviewConfig, renderEditorReview } from './editor-review-render';
import { checkRoute } from './routes';

const routePoint = z.object({ x: z.number().finite().min(-1000).max(1000), z: z.number().finite().min(-1000).max(1000) }).strict();
const requestedRoute = z.object({ label: z.string().trim().min(1).max(80), floor_id: z.string().min(1).max(100),
  from: routePoint, to: routePoint, clearance: z.number().min(.4).max(2).default(.8) }).strict();
const buildSchema = z.object({
  batches: z.array(operationsSchema).min(1).max(5),
  design_brief: designBriefSchema.optional(),
  requested_requirements: requestedRequirementsSchema.optional(),
  requested_routes: z.array(requestedRoute).max(6).optional(),
  auto_repair: z.boolean().default(false),
}).strict();

export function parseWorkspaceBuild(json: string) {
  let input: unknown;
  try { input = JSON.parse(json); }
  catch { throw new McpToolError('invalid_input', 'build_json must contain valid JSON.'); }
  const build = buildSchema.safeParse(input);
  if (!build.success) {
    const names = new Set<string>();
    const issues = build.error.issues.slice(0, 20).map(({ path, message, code }) => {
      if (path[0] !== 'batches' || typeof path[1] !== 'number' || typeof path[2] !== 'number')
        return { path, message, code };
      const operation = (input as { batches?: unknown[][] }).batches?.[path[1]]?.[path[2]];
      const op = (operation as { op?: unknown })?.op;
      if (typeof op === 'string' && operationNames.some(name => name === op)) names.add(op);
      return { path, message, code, ...(typeof op === 'string' && { op }),
        ...(code === 'invalid_union' && path[3] === 'op' && {
          message: 'Unknown operation name. Read get_build_schema.',
        }) };
    });
    throw new McpToolError('invalid_input', 'The workspace build contains invalid arguments.',
      { issues, next_steps: [names.size
        ? 'Call get_build_schema with operations: "' + [...names].slice(0, 8).join(',') + '" and use each required field.'
        : 'Call get_build_schema for the build format and supported operation names.'] });
  }
  return build.data;
}

const buildFields = {
  name: z.string().trim().min(1).max(120).optional().describe('Name for a new private project. Omit when editing an existing project.'),
  project_id: projectIdSchema.optional(),
  base_revision: revisionSchema.optional().describe('Required for existing projects. Use the saved revision from get_project.'),
  request_id: requestIdSchema,
  build_json: z.string().min(2).max(180_000).describe('Use get_build_schema for exact operation fields. JSON with batches of up to 100 operations each, plus optional design_brief, requested_requirements, requested_routes and auto_repair. Use ground for the first floor.'),
};
type BuildInput = z.output<z.ZodObject<typeof buildFields>>;

export function registerWorkspaceBuildTools(server: McpServer, service: ProjectService, principal: McpPrincipal, origin: string) {
  function checkTarget(input: BuildInput, scope: 'projects:read' | 'projects:write') {
    authorize(principal, scope, input.project_id);
    if (input.project_id ? input.base_revision === undefined || input.name !== undefined : !input.name || input.base_revision !== undefined)
      throw new McpToolError('invalid_input', 'Supply name for creation, or project_id and base_revision for an existing project.');
    if (!input.project_id && principal.projectIds) throw new McpToolError('insufficient_scope', 'Project-restricted tokens cannot create projects.');
  }

  async function stage(input: BuildInput) {
    const build = parseWorkspaceBuild(input.build_json);
    const identity = { contract: 'workspace-build-v1', actor: principal.userId, name: input.name,
      project_id: input.project_id, base_revision: input.base_revision, request_id: input.request_id, build };
    const project = input.project_id ? await service.get(input.project_id) : {
      name: input.name!, document: withEntityIds(payloadHash(identity), emptyDocument),
    };
    if (input.project_id && input.base_revision !== project.document.revision)
      throw new McpToolError('revision_conflict', 'The saved workspace changed. Read the latest revision and preview again.',
        { current_revision: project.document.revision });
    const fullMaterials = (await service.plan()).features.has('fullMaterials');
    const result = stageWorkspaceBuild(project, build, fullMaterials);
    const proposal_hash = payloadHash(result.document);
    const binding = { identity, fullMaterials, proposal_hash };
    return { ...result, proposal_hash, binding };
  }

  server.registerTool('get_build_schema', {
    description: 'Get the exact required and optional fields for atomic workspace build operations. Call before previewing. Request up to eight comma-separated operation names.',
    inputSchema: { operations: z.string().trim().min(1).max(320).optional() },
    outputSchema: toolOutputSchema, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ operations }) => {
    try {
      authorize(principal, 'projects:read');
      const names = [...new Set((operations ?? 'add_room,add_opening,add_floor,add_stair').split(',').map(name => name.trim()).filter(Boolean))];
      if (names.length > 8) throw new McpToolError('invalid_input', 'Request up to eight operation names per call.');
      return toolResult({
        build: { batches: 'Array of 1–5 arrays of 1–100 operations. Each operation has op and the named fields below.',
          ground_floor_ref: 'ground', coordinates: 'Metres on X/Z. Rotation is in degrees.',
          optional_fields: ['design_brief', 'requested_requirements', 'requested_routes', 'auto_repair'],
          requested_routes: { format: { label: 'Hall to gallery', floor_id: 'ground', from: { x: 1, z: 1 },
            to: { x: 4, z: 4 }, clearance: 1.2 }, max_routes: 6 },
          reuse_refs: 'Declare unique ref strings on creates. Address existing entities with their id or earlier ref.' },
        example: { batches: [[{ op: 'add_room', floor_id: 'ground', ref: 'hall', label: 'Great Hall', x: 0, z: 0, width: 10, depth: 8 },
          { op: 'add_opening', floor_id: 'ground', ref: 'entrance', room_id: 'hall', type: 'opening', variant: 'opening-archway',
            wall: 'south', position: 5, width: 2, height: 2.4 }]] },
        schemas: names.map(describeOperationShape).filter(Boolean),
        unknown_operations: names.filter(name => !operationNames.some(supported => supported === name)),
        operations: operationNames,
      });
    } catch (error) { return toolFailure(planError(error)); }
  });

  server.registerTool('preview_workspace_build', {
    description: 'Stage a complete private workspace and inspect a native image of the draft before creating a project. Read get_build_schema before writing operations. Pass the same build arguments and the returned preview_token to save_workspace_build, omitting preview_view and preview_floor.',
    inputSchema: { ...buildFields, preview_floor: z.string().min(1).max(100).optional().describe('Floor ID or build ref. Defaults to the active floor.'),
      preview_view: z.enum(['none', 'plan_2d', 'cutaway', 'front', 'exterior', 'eye_level']).optional()
        .describe('Defaults to a cutaway image. Exterior and eye_level use the editor renderer where available.') },
    outputSchema: toolOutputSchema, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ preview_floor, preview_view, ...input }) => {
    try {
      checkTarget(input, 'projects:read');
      const result = await stage(input);
      const target = preview_floor ? result.refs[preview_floor] ?? preview_floor : result.document.projectFloorPlan.activeFloorId;
      if (!result.document.projectFloorPlan.floors.some(floor => floor.id === target))
        throw new McpToolError('not_found', 'Preview floor not found. Use a saved floor ID or build ref.');
      const view = preview_view ?? 'cutaway';
      const render = view === 'none' ? undefined : await renderDraft(result.document, target, view);
      const response = toolResult({ ready: result.ready, proposal_hash: result.proposal_hash,
        preview_token: signPreview(result.binding), workspace_review: result.review,
        requirements: result.requirements, routes: result.routes, auto_repairs: result.repairs, visual_preview: render?.evidence,
        floors: result.document.projectFloorPlan.floors.map(floor => ({
          floor_id: floor.id, label: floor.label, elevation: floor.elevation, wall_height: floor.state.roomHeight,
          rooms: floor.state.rooms.length + floor.state.closedShapes.filter(shape => !shape.cutout?.enabled).length,
          stairs: floor.state.stairs.length, furniture: floor.state.furniture.length,
        })) });
      return render ? { ...response, content: [...response.content, ...render.images] } : response;
    } catch (error) { return toolFailure(planError(error)); }
  });

  server.registerTool('save_workspace_build', {
    description: 'Save the entire previewed workspace as one private revision using the same arguments and preview_token. A blocked build leaves the existing project and project list unchanged. The editor URL is returned after the save commits.',
    inputSchema: { ...buildFields, preview_token: z.string().min(1).max(2048) }, outputSchema: toolOutputSchema,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
  }, async ({ preview_token, ...input }) => {
    try {
      checkTarget(input, 'projects:write');
      const hash = payloadHash({ tool: 'save_workspace_build', input, preview_token });
      const receipt = await service.receipt(input.request_id, hash);
      const done = (saved: { project_id: string; revision: string }) =>
        ({ ...saved, editor_url: origin + '/projects/' + encodeURIComponent(saved.project_id) });
      if (receipt) return toolResult({ ...done(receipt), replayed: true });
      const result = await stage(input);
      verifyPreview(preview_token, result.binding);
      if (!result.ready) throw new McpToolError('workspace_not_ready', 'Resolve blocking findings, unverified routes and explicit requirements before saving.',
        { review: result.review, unresolved: result.unresolved, routes: result.routes.filter(route => !route.connected) });
      const saved = await service.write({ requestId: input.request_id, hash, projectId: input.project_id ?? randomUUID(),
        name: input.name, create: !input.project_id, baseRevision: input.base_revision ?? null, document: result.document,
        result: { proposal_hash: result.proposal_hash, refs: result.refs, requirements: result.requirements,
          routes: result.routes, workspace_review: result.review, auto_repairs: result.repairs } });
      return toolResult(done(saved));
    } catch (error) {
      if (error instanceof McpToolError && error.code === 'revision_conflict') {
        try {
          const receipt = await service.receipt(input.request_id, payloadHash({ tool: 'save_workspace_build', input, preview_token }));
          if (receipt) return toolResult({ ...receipt, editor_url: origin + '/projects/' + encodeURIComponent(receipt.project_id), replayed: true });
        } catch (readError) { return toolFailure(planError(readError)); }
      }
      return toolFailure(planError(error));
    }
  });
}

async function renderDraft(document: DesignDocument, floor: string, view: 'plan_2d' | 'cutaway' | 'front' | 'exterior' | 'eye_level') {
  let warning: string | undefined;
  if (view === 'exterior' || view === 'eye_level') {
    if (editorReviewConfig()) {
      try {
        const rendered = await renderEditorReview(document, floor, [view]);
        return { images: rendered.images, evidence: { kind: 'editor_webgl', requested_view: view, views: rendered.evidence } };
      } catch { warning = 'Editor render could not complete. Review the schematic layout.'; }
    } else warning = 'Editor WebGL is unavailable on this deployment. Review the schematic layout.';
  }
  if (!rasterPreviewEnabled()) return { images: [], evidence: { kind: 'unavailable', requested_view: view,
    warning: warning ?? 'Schematic raster previews are disabled on this deployment.' } };
  try {
    const schematic = view === 'eye_level' ? 'cutaway' : view;
    const rendered = await renderRasterPreviews(document, { floor, views: [schematic], size: 640 });
    const views = rendered.data.views.map(item => {
      const { fallback, ...metadata } = item;
      return fallback?.svg ? { ...metadata, fallback } : metadata;
    });
    const available = views.some(item => item.content_index || 'fallback' in item);
    return { images: rendered.images, evidence: { kind: available ? 'schematic' : 'unavailable',
      requested_view: view, warning, ...rendered.data, views } };
  } catch {
    return { images: [], evidence: { kind: 'unavailable', requested_view: view, warning: 'Visual preview could not complete. The structured review is still available.' } };
  }
}

// Cross-batch references use the same fields as the single-batch API.
function resolveReferences(value: unknown, refs: Map<string, string>, field?: string): unknown {
  if (field === 'floorVisibility' && value && typeof value === 'object' && !Array.isArray(value))
    return Object.fromEntries(Object.entries(value).map(([id, visible]) => [refs.get(id) ?? id, visible]));
  if (typeof value === 'string' && field && /^(floor_id|floorId|destination_floor_id|room_id|wall_id|id|targetId|affected_room_ids)$/.test(field))
    return refs.get(value) ?? value;
  if (Array.isArray(value)) return value.map(item => resolveReferences(item, refs, field));
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, resolveReferences(item, refs, key)]));
  return value;
}

export function stageWorkspaceBuild(project: { name: string; document: DesignDocument },
  build: ReturnType<typeof parseWorkspaceBuild>, fullMaterials: boolean) {
  const refs = new Map([['ground', project.document.projectFloorPlan.floors[0].id]]);
  let document = project.document;
  let changed = 0;
  const repairs: string[] = [];
  for (const [index, batch] of build.batches.entries()) {
    for (const operation of batch) {
      const names = [...('ref' in operation ? [operation.ref] : []),
        ...(operation.op === 'add_polygon_room' ? operation.edge_refs ?? [] : [])];
      const duplicate = names.find(ref => refs.has(ref));
      if (duplicate)
        throw new McpToolError('duplicate_reference', 'Use each workspace reference once. The initial floor is named ground.',
          { batch: index + 1, ref: duplicate });
    }
    const operations = operationsSchema.parse(resolveReferences(batch, refs));
    // Bespoke catalog records require the existing project-bound approval flow.
    if (operations.some(operation => operation.op === 'place_furniture' && operation.asset_id.startsWith('custom-')))
      throw new McpToolError('unsupported_asset', 'Place approved bespoke objects using the existing preview and apply tools.');
    const staged = stageDesignPreview({ name: project.name, document }, operations, fullMaterials, {
      ...(index === 0 && build.design_brief && { designBrief: build.design_brief }),
      ...(build.auto_repair && { autoRepair: true }),
    });
    document = staged.preview.document;
    for (const [ref, id] of Object.entries(staged.preview.refs)) refs.set(ref, id);
    repairs.push(...staged.repairs);
    changed += staged.preview.changes.length;
  }
  document = parseDocument(document);
  if (changed === 0 || !document.projectFloorPlan.floors.some(floor =>
    floor.state.rooms.length || floor.state.closedShapes.some(shape => !shape.cutout?.enabled)))
    throw new McpToolError('empty_workspace', 'Add at least one room before saving a workspace build.');
  const layout = checkLayout(document);
  const review = reviewWorkspace(document, { layout });
  const requested = requestedRequirementsSchema.optional().parse(resolveReferences(build.requested_requirements, refs));
  const requirements = requested?.length ? inspectRequirements(document, undefined, requested) : [];
  const unresolved = requirements.filter(item => item.status !== 'placed');
  const routes = (build.requested_routes ?? []).map(({ label, floor_id, from, to, clearance }) => {
    const id = refs.get(floor_id) ?? floor_id;
    const floor = document.projectFloorPlan.floors.find(candidate => candidate.id === id);
    const details = { label, floor_id: id, from, to, clearance };
    if (!floor) return { ...details, connected: false, reason: 'floor_not_found' };
    try {
      const { path, ...route } = checkRoute(floor.state, from, to, clearance);
      return { ...details, ...route };
    } catch (error) {
      if (!(error instanceof McpToolError)) throw error;
      return { ...details, connected: false, reason: error.code, message: error.message };
    }
  });
  return { document, refs: Object.fromEntries(refs), review, requirements, routes, repairs,
    ready: !review.blocking && !review.truncated && !unresolved.length && routes.every(route => route.connected), unresolved };
}
