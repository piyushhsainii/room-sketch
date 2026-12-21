import { designOptions } from './design-options';
import { catalogSearchEnabled } from './catalog-search';
import { stylingReview } from './styling-review';
import { STYLING_DEFAULT } from './design-guidance';
import { observePlanningTool, liveAgentEnabled, beginBuildRun, type BuildRunContext, type CompletedBatchHook } from '@/lib/live-agent/server';
import { documentActivitySummary, operationEffects, failureActivitySummary } from '@/lib/live-agent/activity-summary';
import { z } from 'zod';
import { publicSummary, sanitizeObservedSummary } from '@/lib/live-agent/continuity-validation';
import type { DesignDocument } from './document';
import { designBriefSchema, completeBatchDesign } from './design-completion';
import { requestedRequirementsSchema, inspectRequirements } from './design-requirements';
import { McpToolError } from './errors';
import { checkLayout } from './scene-inspection';
import { describeOperationShape, operationNames, operationSchema, operationsSchema } from './schemas';
import { reviewWorkspace, autoRepairWorkspace } from './workspace-review';
import { parseDocument } from './document-schema';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { authorize, type McpPrincipal } from './auth';
import { emptyDocument, applyOperations } from './document';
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
import { referencePlanSchema, reviewReferencePlan, reviewReferenceScale, referenceOverlay } from './reference-plan';
import { designPlanSchema, designPreferences, reviewDesignPlan } from './design-plan';
import { spaceTopology } from '@/components/workspace/lib/space-topology';

const routePoint = z.object({ x: z.number().finite().min(-1000).max(1000), z: z.number().finite().min(-1000).max(1000) }).strict();
const requestedRoute = z.object({ label: z.string().trim().min(1).max(80), floor_id: z.string().min(1).max(100),
  from: routePoint, to: routePoint, clearance: z.number().min(.4).max(2).default(.8) }).strict();
export const buildSchema = z.object({
  batches: z.array(operationsSchema).min(1).max(5),
  design_brief: designBriefSchema.optional(),
  design_plan: designPlanSchema.optional(),
  requested_requirements: requestedRequirementsSchema.optional(),
  requested_routes: z.array(requestedRoute).max(6).optional(),
  auto_repair: z.boolean().default(false),
  reference_plan: referencePlanSchema.optional(),
  handoff: z.enum(['draft', 'reference_verified']).default('draft'),
}).strict();

// Only static schema fragments are shared across requests. Never cache tool
// envelopes, entitlements, project data or arbitrary caller-supplied keys.
const schemaCache = new Map<string, z.core.JSONSchema.BaseSchema>();
const designPlanJSON = z.toJSONSchema(designPlanSchema, { io: 'input' });

function buildJSONSchema(names: string[], full: boolean) {
  const selected = operationSchema.options.filter(option =>
    names.includes(option.shape.op.value) && operationNames.includes(option.shape.op.value));
  const key = full ? '*' : selected.map(option => option.shape.op.value).join(',');
  const cached = schemaCache.get(key);
  if (cached) return cached;
  const schema = full ? buildSchema : buildSchema.extend({
    batches: z.array(z.array(selected.length ? z.union(selected) : z.never()).min(1).max(100)).min(1).max(5),
  });
  const json = z.toJSONSchema(schema, { io: 'input' });
  if (schemaCache.size >= 32) schemaCache.delete(schemaCache.keys().next().value!);
  schemaCache.set(key, json);
  return json;
}

const requiresNativeReview = (build: z.infer<typeof buildSchema>) => build.handoff === 'reference_verified';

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

export type WorkspaceBuildExtensions = {
  beginRun?: typeof beginBuildRun;
  completedBatch?: CompletedBatchHook;
};
export function registerWorkspaceBuildTools(server: McpServer, service: ProjectService, principal: McpPrincipal, origin: string,
  extensions: WorkspaceBuildExtensions = {}) {
  const beginRun = extensions.beginRun ?? beginBuildRun;
  const visualBinding = (result: { binding: unknown; document: DesignDocument }) => ({ draft: result.binding, review: 'native-all-floors-v1',
    floors: result.document.projectFloorPlan.floors.filter(f => f.state.rooms.length || f.state.closedShapes.length).map(f => f.id),
    views: ['cutaway', 'eye_level', 'exterior'] });
  server.registerTool('inspect_workspace_draft', {
    description: 'Inspect a staged workspace without saving. Returns stable build references and paginated entity labels to resolve review findings. Reuse the same build and proposal_hash for each page.',
    inputSchema: { ...buildFields, cursor: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(100).default(50),
      view: z.enum(['entities', 'findings']).default('entities'), proposal_hash: z.string().optional() },
    outputSchema: toolOutputSchema, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  }, async ({ cursor, limit, view, proposal_hash, ...input }) => {
    try {
      checkTarget(input, 'projects:read'); const result = await stage(input);
      if (proposal_hash && proposal_hash !== result.proposal_hash) throw new McpToolError('stale_draft', 'The draft changed. Restart pagination.');
      if (view === 'findings') return toolResult({ proposal_hash: result.proposal_hash,
        workspace_review: reviewWorkspace(result.document, { cursor, limit }) });
      return toolResult({ proposal_hash: result.proposal_hash, entities: result.entities.slice(cursor, cursor + limit),
        next_cursor: cursor + limit < result.entities.length ? cursor + limit : null, total: result.entities.length });
    } catch (error) { return toolFailure(planError(error)); }
  });
  server.registerTool('review_reference_plan', {
    description: 'Validate vision-extracted floor plan symbols before building. Supply source image hashes, normalized image coordinates, confidence, calibrated geometry and architectural requirements. Returns overlays for comparison with the original images. This tool validates annotations; it does not perform OCR.',
    inputSchema: { reference_plan: referencePlanSchema }, outputSchema: toolOutputSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  }, async ({ reference_plan }) => {
    try {
      authorize(principal, 'projects:read');
      return toolResult({ source_manifest_hash: payloadHash(reference_plan),
        uncertain_features: reference_plan.features.filter(f => f.confidence < .8 || f.interpretation === 'ambiguous').map(f => f.id),
        scale: reference_plan.scale, scale_review: reviewReferenceScale(reference_plan),
        overlays: reference_plan.sources.map(s => ({ source_id: s.id, svg: referenceOverlay(reference_plan, s.id) })),
        next_steps: ['Compare each overlay with its source image. Resolve walls versus zone labels, door swing arcs and uphill stair arrows before creating geometry.'],
      });
    } catch (error) { return toolFailure(planError(error)); }
  });
  function checkTarget(input: BuildInput, scope: 'projects:read' | 'projects:write') {
    authorize(principal, scope, input.project_id);
    if (input.project_id ? input.base_revision === undefined || input.name !== undefined : !input.name || input.base_revision !== undefined)
      throw new McpToolError('invalid_input', 'Supply name for creation, or project_id and base_revision for an existing project.');
    if (!input.project_id && principal.projectIds) throw new McpToolError('insufficient_scope', 'Project-restricted tokens cannot create projects.');
  }

  async function stage(input: BuildInput, run?: BuildRunContext) {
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
    await run?.emit('building', { summary: sanitizeObservedSummary({
      effects: ['Building a private draft from the requested operations.'],
      safe_arguments: { operation_count: build.batches.reduce((total, batch) => total + batch.length, 0), batch_count: build.batches.length, auto_repair: !!build.auto_repair },
    }) });
    const result = await stageWorkspaceBuildObserved(project, build, fullMaterials, run);
    const proposal_hash = payloadHash(result.document);
    const binding = { identity, fullMaterials, proposal_hash };
    return { ...result, proposal_hash, binding };
  }

  server.registerTool('plan_workspace_design', {
    description: 'Plan a complete workspace from text or imagery before generating operations. Supply the desired style. Omit variation_seed for a fresh concept or reuse it to repeat suggestions. Returns catalog options, optional questions and the planning schema.',
    inputSchema: { source: designPlanSchema.shape.source,
      style: designBriefSchema.shape.style, variation_seed: designBriefSchema.shape.variation_seed, decided: z.array(z.enum(['architecture', 'setting', 'detail', 'lighting', 'mood'])).max(5).default([]) },
    outputSchema: toolOutputSchema, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  }, async ({ source, decided, style, variation_seed }) => {
    try {
      authorize(principal, 'projects:read');
      const plan = await service.plan();
      const requestId = randomUUID();
      const run = liveAgentEnabled() && !principal.projectIds && principal.scopes.includes('projects:write')
        ? await beginRun(principal,{requestId,identityHash:'planning'},extensions) : undefined;
      return toolResult({
        ...(run && {run_id:run.id,watch_url:origin+'/projects/'+run.id,build_request_id:requestId,
          live_build:'Open watch_url in a browser tab if supported. Pass run_id to discovery tools. Use build_request_id as request_id for the first new workspace preview and its matching save.'}),
        design_options: designOptions(variation_seed ?? randomUUID(), style ?? '', plan.features.has('fullMaterials')),
        access: { plan: plan.id, project_limit: Number.isFinite(plan.projectLimit) ? plan.projectLimit : null,
          can_write: principal.scopes.includes('projects:write'), scope_allows_create: principal.scopes.includes('projects:write') && !principal.projectIds },
        discovery: { catalog_tool: catalogSearchEnabled() ? 'search_catalog_batch' : 'search_catalog', schema_tool: 'get_build_schema',
          ...(catalogSearchEnabled() && { catalog_batch: { max_searches: 8, guidance: 'Group needs by room in a single call. Start with limit 3 per search.' } }),
          guidance_topics: source === 'floor_plan' || source === 'mixed' ? ['workflow', 'furniture_models'] : ['furniture_models'],
          native_review_available: !!editorReviewConfig() },
        styling_guidance: STYLING_DEFAULT,
        questions: Object.entries(designPreferences).filter(([key]) => !decided.some(value => value === key))
          .map(([key, choices]) => ({ key, choices: [...choices, 'Use your judgment'] })),
        source_guidance: source === 'exterior_photo'
          ? 'Extract visible massing, roof, facade, windows and materials. Treat hidden rooms, dimensions and stair location as assumptions.'
          : 'Record explicit requirements and observed features. Separate interpretation and estimated dimensions from facts. For floor plans use review_reference_plan and the reference_verified handoff.',
        steps: [
          'Ask only consequential unanswered questions in one turn. Proceed if the user already answered or delegated the choice.',
          'Plan distinct room functions and dimensions by floor, entry, direct doorway connections, and stair approach and arrival spaces.',
          'Plan furniture groupings, clearances, material transitions and daylight before generating operations. Use requested_requirements for room-scoped furniture and design_brief for style and lighting.',
          'Include design_plan in build_json with room and stair refs. Review each populated floor and the exterior where available. Repair findings and save a ready design automatically when the user requested creation or edits.',
        ],
        design_plan_schema: designPlanJSON,
      });
    } catch (error) { return toolFailure(planError(error)); }
  });

  server.registerTool('get_build_schema', {
    description: 'Get build metadata and exact fields for up to eight selected operations. Use summary=true for field lists without nested JSON Schema. Use full=true only for the complete schema.',
    inputSchema: { run_id: z.string().uuid().optional(), operations: z.string().trim().min(1).max(320).optional(), full: z.boolean().default(false), summary: z.boolean().default(false) },
    outputSchema: toolOutputSchema, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ operations, full, summary, run_id }) => {
    try {
      authorize(principal, 'projects:read');
      const names = [...new Set((operations ?? 'add_room,add_opening,add_floor,add_stair').split(',').map(name => name.trim()).filter(Boolean))];
      if (names.length > 8) throw new McpToolError('invalid_input', 'Request up to eight operation names per call.');
      await observePlanningTool(principal,run_id,'get_build_schema');
      const fieldsOnly = summary && !full;
      return toolResult({
        build: { batches: 'Array of 1–5 arrays of 1–100 operations. Each operation has op and the named fields below.',
          ground_floor_ref: 'ground', coordinates: 'Metres on X/Z. Rotation is in degrees.',
          optional_fields: ['design_plan', 'design_brief', 'requested_requirements', 'requested_routes', 'auto_repair', 'reference_plan', 'handoff'],
          ...(!fieldsOnly && { json_schema: buildJSONSchema(names, full) }),
          schema_scope: fieldsOnly ? 'field_summary' : full ? 'complete' : 'build_metadata_and_selected_operation_fields',
          coordinate_conventions: { add_room: 'northwest corner; metres', roof_sections: 'northwest corner; metres',
            place_furniture: 'footprint centre; metres', place_outdoor: 'footprint centre; metres. Positive yaw turns +Z toward +X.',
            furniture_direction: 'Use headboard_wall for beds and face_toward {x,z} for sofas and directional chairs. Omit rotation with either. Furniture turns clockwise from catalog facing_at_zero. For north-facing models 0/90/180/270 are north/east/south/west.',
            add_stair: 'unrotated northwest footprint corner; rotates about its centre; uphill heading in degrees' },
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
    description: 'Stage a complete private workspace and inspect the draft before creating a project. Native images are optional for draft handoffs; reference_verified requires native review. Read get_build_schema before writing operations. Pass the same build arguments and the returned preview_token to save_workspace_build, omitting preview_view and preview_floor.',
    inputSchema: { ...buildFields, decision_summary: z.string().trim().min(1).max(600).optional().describe('Brief public rationale for an important design decision.'), preview_floor: z.string().min(1).max(100).optional().describe('Floor ID or build ref. Defaults to the active floor.'),
      preview_view: z.enum(['none', 'plan_2d', 'cutaway', 'front', 'exterior', 'eye_level', 'review']).optional()
        .describe('Defaults to review for planned or reference-verified builds and cutaway otherwise. Exterior and eye_level use the editor renderer where available.') },
    outputSchema: toolOutputSchema, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ preview_floor, preview_view, decision_summary, ...input }) => {
    let run: BuildRunContext | undefined;
    try {
      checkTarget(input, 'projects:read');
      run = await beginRun(principal, {requestId:input.request_id,resumePlanning:true,projectId:input.project_id,baseRevision:input.base_revision,identityHash:payloadHash(input)}, extensions);
      const result = await stage(input, run);
      const target = preview_floor ? result.refs[preview_floor] ?? preview_floor : result.document.projectFloorPlan.activeFloorId;
      if (!result.document.projectFloorPlan.floors.some(floor => floor.id === target))
        throw new McpToolError('not_found', 'Preview floor not found. Use a saved floor ID or build ref.');
      const build = parseWorkspaceBuild(input.build_json);
      const strict = requiresNativeReview(build);
      const view = preview_view ?? (strict || build.design_plan ? 'review' : 'cutaway');
      if (view !== 'none') await run?.emit('validating', { key:'preview:rendering', summary:sanitizeObservedSummary({ effects:[`Preparing the ${view.replaceAll('_',' ')} preview image.`] }) });
      let nativeReviewed = false;
      const render = view === 'none' ? undefined : view === 'review' ? await (async () => {
        const populated = result.document.projectFloorPlan.floors.filter(f => f.state.rooms.length || f.state.closedShapes.length);
        const fallback = async (warning: string) => {
          const images: Array<Awaited<ReturnType<typeof renderDraft>>['images'][number]> = [];
          const floors = [];
          for (const floor of populated) {
            const draft = await renderDraft(result.document, floor.id, 'cutaway');
            floors.push({ floor_id: floor.id, first_image: draft.images.length ? images.length + 1 : null, view: draft.evidence });
            images.push(...draft.images);
          }
          return { images, evidence: { kind: 'unavailable', warning, schematic_floors: floors } };
        };
        if (!editorReviewConfig()) return fallback('Native review is not configured. Schematic views are for layout review.');
        const images: Awaited<ReturnType<typeof renderEditorReview>>['images'] = [], floors = [];
        try {
          for (const floor of populated) {
            const capture = await renderEditorReview(result.document, floor.id, ['cutaway', 'eye_level', 'exterior']);
            images.push(...capture.images); floors.push({ floor_id: floor.id, views: capture.evidence });
          }
          nativeReviewed = floors.length > 0 && floors.every(f => f.views.every(v => !v.assets.pending && !v.assets.fallbacks.length));
          return { images, evidence: { kind: 'editor_webgl', floors, assets_complete: nativeReviewed } };
        } catch { return fallback('Native review did not finish for every floor. Retry native review or inspect the schematic layout.'); }
      })() : await renderDraft(result.document, target, view);
      const ready = result.ready && (!strict || nativeReviewed);
      await run?.emit(ready ? 'preview_ready' : 'needs_attention', {
        key: ready ? 'preview_ready' : 'preview_needs_attention',
        decision: decision_summary && publicSummary(decision_summary),
        summary: sanitizeObservedSummary({ ...documentActivitySummary(result.document),
         effects: [ready ? 'Preview prepared. Review the draft before saving.' : 'Preview prepared with unresolved requirements. The draft has not been saved.',
          ...(result.repairs.length ? [`${result.repairs.length} automatic repairs applied to the draft.`] : [])], checks: [{
          code: 'workspace_readiness', status: ready ? 'passed' : 'failed',
          summary: ready ? 'Draft meets its save requirements.' : 'Draft has unresolved save requirements.',
        }, { code: 'geometry', status: result.readiness.geometry_valid ? 'passed' : 'failed', summary: result.readiness.geometry_valid ? 'No blocking geometry findings.' : 'Geometry review has blocking or incomplete findings.' },
        ...(result.routes.length ? [{ code: 'requested_routes', status: result.routes.every(route => route.connected) ? 'passed' as const : 'failed' as const,
          summary: `${result.routes.filter(route => route.connected).length} of ${result.routes.length} requested routes verified.` }] : []),
        ...(view === 'review' || strict ? [{ code: 'native_visual_review', status: nativeReviewed ? 'passed' as const : 'warning' as const,
          summary: nativeReviewed ? 'Native editor views captured for every populated floor.' : 'Native visual review is unavailable or incomplete.' }] : [])] }),
      });
      const response = toolResult({ next_action: ready ? { tool: 'save_workspace_build', instruction: 'After inspecting the available preview and findings, save automatically if creation or editing was requested. Reuse the same request_id, build arguments and preview tokens.' } : { instruction: 'Resolve blocking findings or missing required evidence and preview again.' }, ...(run && { run_id: run.id, watch_url: origin+'/projects/'+(input.project_id ?? run.id) }), ready,
        readiness: { ...result.readiness, native_visual_review: nativeReviewed ? 'captured' : view === 'review' || render?.evidence.kind === 'unavailable' ? 'unavailable' : 'not_reviewed' },
        ...(nativeReviewed ? { visual_review_token: signPreview(visualBinding(result)) } : {}), reference_review: result.referenceReview, design_plan_review: result.designPlanReview,
        refs: result.refs, entities: result.entities.slice(0, 100), entities_next_cursor: result.entities.length > 100 ? 100 : null,
        proposal_hash: result.proposal_hash,
        styling_review: stylingReview(result.document),
        preview_token: signPreview(result.binding), workspace_review: result.review,
        requirements: result.requirements, routes: result.routes, auto_repairs: result.repairs, visual_preview: render?.evidence,
        floors: result.document.projectFloorPlan.floors.map(floor => ({
          floor_id: floor.id, label: floor.label, elevation: floor.elevation, wall_height: floor.state.roomHeight,
          rooms: floor.state.rooms.length + floor.state.closedShapes.filter(shape => !shape.cutout?.enabled).length,
          stairs: floor.state.stairs.length, furniture: floor.state.furniture.length,
        })) });
      return render ? { ...response, content: [...response.content, ...render.images] } : response;
    } catch (error) { await run?.emit(error instanceof McpToolError && error.code === 'revision_conflict' ? 'conflict' : 'needs_attention', { summary:failureActivitySummary(error) }); return toolFailure(planError(error)); }
  });

  server.registerTool('save_workspace_build', {
    description: 'Save a ready preview as one private revision using identical arguments and preview_token. For a requested creation, call automatically after inspecting the preview; no separate chat approval is needed. Reference_verified requires visual_review_token. A blocked build leaves projects unchanged.',
    inputSchema: { ...buildFields, preview_token: z.string().min(1).max(2048), visual_review_token: z.string().min(1).max(2048).optional() }, outputSchema: toolOutputSchema,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
  }, async ({ preview_token, visual_review_token, ...input }) => {
    let run: BuildRunContext | undefined;
    try {
      checkTarget(input, 'projects:write');
      const hash = payloadHash({ tool: 'save_workspace_build', input, preview_token, ...(visual_review_token && { visual_review_token }) });
      run = await beginRun(principal, {requestId:input.request_id,projectId:input.project_id,baseRevision:input.base_revision,identityHash:payloadHash(input)}, extensions);
      await run?.bindSave(hash);
      const receipt = await service.receipt(input.request_id, hash);
      const done = async (saved: { project_id: string; revision: string }) => {
        await run?.emit('saved',{key:'saved:'+saved.revision,revision:saved.revision,projectId:saved.project_id});
        return { ...saved, ...(run && {run_id:run.id}), editor_url: origin + '/projects/' + encodeURIComponent(saved.project_id) };
      };
      if (receipt) return toolResult({ ...await done(receipt), replayed: true });
      const result = await stage(input, run);
      verifyPreview(preview_token, result.binding);
      const strict = requiresNativeReview(parseWorkspaceBuild(input.build_json));
      if (strict && !visual_review_token) throw new McpToolError('native_review_required', 'Reference-verified handoffs require preview_view review and its visual_review_token.', {
        next_steps: ['Request preview_view review for the same build and inspect all native images. If the native renderer is unavailable, report that reference verification is incomplete.'],
      });
      if (visual_review_token) verifyPreview(visual_review_token, visualBinding(result));
      if (!result.ready) throw new McpToolError('workspace_not_ready', 'Resolve blocking findings, unverified routes and explicit requirements before saving.',
        { review: result.review, unresolved: result.unresolved, routes: result.routes.filter(route => !route.connected), design_plan_review: result.designPlanReview });
      await run?.emit('saving', { summary: documentActivitySummary(result.document, ['Preview verified. Saving the draft as one private revision.']) });
      const saved = await service.write({ requestId: input.request_id, hash, projectId: input.project_id ?? run?.id ?? randomUUID(),
        name: input.name, create: !input.project_id, baseRevision: input.base_revision ?? null, document: result.document,
        result: { proposal_hash: result.proposal_hash, refs: result.refs, requirements: result.requirements,
          routes: result.routes, workspace_review: result.review, auto_repairs: result.repairs,
          readiness: { ...result.readiness, native_visual_review: visual_review_token ? 'captured' : editorReviewConfig() ? 'not_reviewed' : 'unavailable' }, reference_review: result.referenceReview } });
      return toolResult(await done(saved));
    } catch (error) {
      if (error instanceof McpToolError && error.code === 'revision_conflict') {
        try {
          const receipt = await service.receipt(input.request_id, payloadHash({ tool: 'save_workspace_build', input, preview_token, ...(visual_review_token && { visual_review_token }) }));
          if (receipt) {
            await run?.emit('saved', { key: 'saved:'+receipt.revision, revision: receipt.revision, projectId: receipt.project_id });
            return toolResult({ ...receipt, ...(run && { run_id: run.id }), editor_url: origin + '/projects/' + encodeURIComponent(receipt.project_id), replayed: true });
          }
        } catch (readError) { return toolFailure(planError(readError)); }
      }
      await run?.emit(error instanceof McpToolError && error.code === 'revision_conflict' ? 'conflict' : 'needs_attention', { summary:failureActivitySummary(error) });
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
  if (typeof value === 'string' && field && /^(floor_id|floorId|destination_floor_id|room_id|target_room_id|entity_id|wall_id|id|targetId|affected_room_ids)$/.test(field))
    return refs.get(value) ?? value;
  if (Array.isArray(value)) return value.map(item => resolveReferences(item, refs, field));
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, key === 'id' && !('op' in value) ? item : resolveReferences(item, refs, key)]));
  return value;
}

function* workspaceBuildSteps(project: { name: string; document: DesignDocument },
  build: ReturnType<typeof parseWorkspaceBuild>, fullMaterials: boolean) {
  const refs = new Map([['ground', project.document.projectFloorPlan.floors[0].id]]);
  let document = project.document;
  let changed = 0;
  const repairs: string[] = [];
  const completedOperations: ReturnType<typeof operationsSchema.parse> = [];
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
    const staged = (() => { try { return withEntityIds(payloadHash({ document, operations, fullMaterials }),
      () => applyOperations(document, operations, fullMaterials)); } catch (error) {
      if (error instanceof McpToolError) throw new McpToolError(error.code, error.message, {
        ...(error.details && typeof error.details === 'object' ? error.details : {}), batch_index: index,
      });
      throw error;
    } })();
    document = staged.document;
    for (const [ref, id] of Object.entries(staged.refs)) refs.set(ref, id);
    completedOperations.push(...operations);
    changed += staged.changes.length;
    yield { document, batchIndex: index, affectedEntityIds: Object.values(staged.refs) };
  }
  // Completion must see the complete atomic proposal, including explicit outdoor objects and roof.
  withEntityIds(payloadHash({ document, build, fullMaterials, phase: 'completion' }), () => {
    completeBatchDesign(document, completedOperations, fullMaterials, { name: project.name, brief: build.design_brief, previous: project.document });
    if (build.auto_repair) repairs.push(...autoRepairWorkspace(document));
  });
  document = parseDocument(document);
  if (changed === 0 || !document.projectFloorPlan.floors.some(floor =>
    floor.state.rooms.length || floor.state.closedShapes.some(shape => !shape.cutout?.enabled)))
    throw new McpToolError('empty_workspace', 'Add at least one room before saving a workspace build.');
  const oldManifest = project.document.projectFloorPlan.referencePlan;
  const reference = build.reference_plan ? referencePlanSchema.parse(resolveReferences(build.reference_plan, refs)) :
    oldManifest ? referencePlanSchema.parse(oldManifest.manifest) : undefined;
  if (oldManifest && build.reference_plan && payloadHash(reference) !== oldManifest.manifestHash)
    throw new McpToolError('reference_manifest_changed', 'The saved source interpretation is immutable. Preserve its requirements and source mapping; create a new draft project for a revised interpretation.');
  if (reference) document.projectFloorPlan.referencePlan = { manifest: reference, manifestHash: payloadHash(reference) };
  const layout = checkLayout(document);
  const review = reviewWorkspace(document, { layout });
  const plan = build.design_plan && designPlanSchema.parse(resolveReferences(build.design_plan, refs));
  const designPlanReview = plan && reviewDesignPlan(document, plan);
  const requested = requestedRequirementsSchema.optional().parse(resolveReferences(build.requested_requirements, refs));
  const requirements = inspectRequirements(document, undefined, [...(reference?.requirements ?? []), ...(requested ?? [])]);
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
  const referenceReview = reference ? reviewReferencePlan(document, reference) : undefined;
  const entities = document.projectFloorPlan.floors.flatMap(f => [
    ...f.state.rooms.map(e => ({ id: e.id, label: e.label, type: 'room', floor_id: f.id })),
    ...f.state.closedShapes.map(e => ({ id: e.id, label: e.label, type: 'polygon', floor_id: f.id })),
    ...f.state.furniture.map(e => ({ id: e.id, label: e.type, type: 'furniture', floor_id: f.id })),
    ...f.state.stairs.map(e => ({ id: e.id, label: e.type, type: 'stair', floor_id: f.id })),
  ]).map(e => ({ ...e, refs: [...refs].filter(([, id]) => id === e.id).map(([ref]) => ref) }));
  const labels = new Map(entities.map(e => [e.id, e]));
  for (const finding of review.findings) Object.assign(finding, {
    entities: finding.entity_ids.map(id => labels.get(id) ?? { id, refs: [...refs].filter(([, value]) => value === id).map(([ref]) => ref) }),
  });
  const circulationVerified = review.circulation.verified && !review.findings.some(f => /room_without_access|room_unreachable|stair_.*blocked|stair_wall|missing_floor/.test(f.code)) &&
    document.projectFloorPlan.floors.every(f => { const t = spaceTopology(f.state); return t.spaces.length <= 1 || t.entrances.size > 0 ||
      document.projectFloorPlan.floors.some(s => s.state.stairs.some(stair => stair.toLevel === f.id)); });
  const readiness = { schema_valid: true, geometry_valid: !review.blocking && !review.analysis_truncated,
    circulation_verified: circulationVerified && routes.every(route => route.connected),
    design_plan_met: designPlanReview ? !designPlanReview.findings.length && circulationVerified : undefined,
    reference_verified: referenceReview?.status === 'annotation_match' && !unresolved.length,
    native_visual_review: 'not_reviewed' as const };
  return { document, refs: Object.fromEntries(refs), review, requirements, routes, repairs, entities, referenceReview, designPlanReview, readiness,
    ready: !review.blocking && !review.analysis_truncated && !unresolved.length && routes.every(route => route.connected) &&
      (!designPlanReview || readiness.design_plan_met) &&
      (build.handoff !== 'reference_verified' || readiness.circulation_verified && readiness.reference_verified), unresolved };
}

// Preserve the synchronous staging API for legacy callers and fixtures.
export function stageWorkspaceBuild(...args: Parameters<typeof workspaceBuildSteps>) {
 const steps=workspaceBuildSteps(...args);
 let next=steps.next();
 while(!next.done) next=steps.next();
 return next.value;
}
export async function stageWorkspaceBuildObserved(project: Parameters<typeof workspaceBuildSteps>[0],
 build: Parameters<typeof workspaceBuildSteps>[1], fullMaterials: boolean, run?: BuildRunContext) {
 const steps=workspaceBuildSteps(project,build,fullMaterials);
 let next=steps.next();
 while(!next.done) {
  await run?.emit('building', { key: `batch:${next.value.batchIndex}`, summary: documentActivitySummary(next.value.document,
    [`Batch ${next.value.batchIndex + 1} of ${build.batches.length} completed.`, ...operationEffects(build.batches[next.value.batchIndex])]) });
  await run?.completedBatch(next.value);
  if(next.value.batchIndex===build.batches.length-1) await run?.emit('validating');
  next=steps.next();
 }
 await run?.completedBatch({document:next.value.document,batchIndex:build.batches.length,final:true,affectedEntityIds:Object.values(next.value.refs).slice(1)});
 return next.value;
}
