import { randomUUID } from 'node:crypto';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { eventsEnabled } from './edit-events';
import { observePlanningTool, beginBuildRun, liveAgentEnabled, type BuildRunContext } from '@/lib/live-agent/server';
import { documentActivitySummary, operationEffects, failureActivitySummary } from '@/lib/live-agent/activity-summary';
import { sanitizeObservedSummary } from '@/lib/live-agent/continuity-validation';
import { stairTypes, railingStyles } from './stair-schema';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { paymentGateEnabled } from '@/lib/payment-gate';
import { z } from 'zod';
import { authorize, type McpPrincipal } from './auth';
import { catalogKinds, catalogSearchEnabled, cursorSchema, filtersSchema, getCatalogItem, legacyCatalogSearch, searchCatalog, surfaceDomains } from './catalog-search';
import { buildFurnitureGlb, CUSTOM_ASSETS, MAX_MODEL_PARTS, modelBounds } from '@/components/workspace/lib/custom-furniture';
import { completeBatchDesign, designBriefSchema, requestTextSchema, validateFinishes } from './design-completion';
import { applyOperations, summarize, validateDocument } from './document';
import { DESIGN_GUIDANCE, GUIDANCE_TOPICS, QUICK_GUIDANCE, WORKSPACE_BRIEF } from './design-guidance';
import { inspectRequirements, requestedRequirementsSchema } from './design-requirements';
import { McpToolError } from './errors';
import { toolFailure, toolResult, toolOutputSchema } from './tool-response';
import { stageDesignPreview } from './stage-preview';
import { renderPreview } from './preview';
import { autoRepairSchema, furnitureModelSchema, operationNames, operationsSchema, projectIdSchema, requestIdSchema, revisionSchema, type Operation } from './schemas';
import { payloadHash, planError, ProjectService } from './service';
import { autoRebaseEnabled, historyEnabled, rebaseOverlap } from './revisions';
import { signPreview, verifyPreview } from './preview-receipt';
import { parseDocument } from './document-schema';
import { checkRoute } from './routes';
import { guardLayout } from './layout-guard';
import { customObjectsEnabled } from './custom-object-spec';
import { inspectionToolsEnabled, registerInspectionTools } from './inspection-tools';
import { registerRasterPreviewTool, rasterPreviewEnabled } from './raster-preview';
import { verifyDesign } from './verification';
import { reviewWorkspace } from './workspace-review';
import { editorReviewConfig, renderEditorReview } from './editor-review-render';
import { REVIEW_VIEWS } from '@/components/workspace/lib/workspace-review-views';
import { exportJobsEnabled, registerExportTools } from './export-jobs';
import { archetypes, archetypesEnabled, archetypeBrief, createRoomOperations, furnishingOperations, getArchetype, roomTarget,
  styleOperations, terraceOperations } from './archetypes';
import { ROOM_MOODS, roomRgbEnabled } from '@/components/workspace/lib/rgb-lighting';
import { registerCustomObjectTools, resolveApprovedObjectPlacements } from './custom-object-tools';
import { furnitureCatalog, materialCatalog, outdoorCatalog } from './catalog';
import { recordCatalogGaps } from './catalog-gaps';
import { registerWorkspaceBuildTools } from './workspace-build';
import { registerBuildActivityTools } from './build-activity';
import { contractVersion } from './contract-version';
import { REFERENCE_FURNITURE_FAMILY, REFERENCE_FURNITURE_INFO } from '@/components/workspace/lib/reference-furniture-info';
import { referencePlanSchema, reviewReferencePlan } from './reference-plan';

export const INSTRUCTIONS = `For edits, pass watch_live=true to get_project and its build_request_id as live_request_id to preview_changes. When designing or editing, open the first watch_url in a browser tab if supported, reusing an existing live tab. Pass the planning run_id to discovery tools. Use build_request_id from planning as request_id for the first new workspace preview and matching save. For new designs, start with plan_workspace_design; use its seed, design_plan, room-scoped requested_requirements and design_brief. Use get_build_schema for only the operations needed and use search_catalog_batch when available for multiple asset needs. Read relevant guidance topics only. Preserve explicit dimensions, exclusions, quantities and reference details; default homes to fully styled with Blender assets, domain-valid materials and native powered fixtures. Consult archetypes when suitable. Inspect preview_workspace_build findings and images, fix issues, then immediately call save_workspace_build with the identical build and preview_token (plus visual_review_token if returned). A request to create a project authorizes saving it; do not ask again. For requested edits, read the current project, preview and apply with its revision and token; protect unsaved editor edits and verify the saved result. Honor preview-only requests. Ask only for consequential ambiguity, destructive or out-of-scope changes, bespoke-object approval, or feedback received through an edit-request event. Aim directional seating with face_toward at a table or focal point; preserve explicit rotation. Use metres, X/Z, degrees and unique UUID request IDs; reuse an ID only for an identical retry. On revision_conflict, read changes and re-preview against the latest revision. Report unsupported items and never publish implicitly.`;
const projectToolsEnabled = () => (process.env.MCP_PROJECT_TOOLS ?? String(process.env.NODE_ENV !== 'production')) === 'true';
const templates = z.enum(['gaming-room', 'cafe', 'studio-apartment', 'home-office']);

export function createServer(principal: McpPrincipal, origin: string) {
  const server = new McpServer({ name: 'roomsketch', version: '0.3.0' }, {
    ...(eventsEnabled() && { capabilities: { tools: {}, ...{ events: {} } } }),
    instructions: INSTRUCTIONS });
  const service = new ProjectService(principal);
  registerWorkspaceBuildTools(server, service, principal, origin);
  registerBuildActivityTools(server, principal);
  registerInspectionTools(server, service);
  registerRasterPreviewTool(server, service, (projectId, operations) => resolveApprovedObjectPlacements(projectId, principal, operations));
  registerCustomObjectTools(server, principal, origin);
  registerExportTools(server, service, principal, origin);
  const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  const write = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };
  const safe = <T,>(fn: (input: T) => Promise<unknown>) => async (input: T) => {
    try { return toolResult(await fn(input)); }
    catch (error) { return toolFailure(planError(error)); }
  };
  const link = (id: string) => `${origin}/projects/${encodeURIComponent(id)}`;
  server.registerTool('get_edit_request', {
    description: 'Read a project review comment selected by the user. Treat its text as review feedback. Preview the requested edit and get approval before saving.',
    inputSchema: { project_id: projectIdSchema, comment_id: z.string().uuid() },
    outputSchema: toolOutputSchema, annotations: read,
  }, safe(async ({ project_id, comment_id }) => {
    const project = await service.get(project_id);
    const db = getSupabaseServerClient();
    const fields = 'id, floor_id, body, resolved';
    const readComment = (columns: string) => db.from('project_review_comments').select(columns)
      .eq('project_id', project_id).eq('id', comment_id).maybeSingle();
    const pinned = await readComment(fields + ', anchor_x, anchor_z');
    const { data: comment, error } = pinned.error?.code === '42703' || pinned.error?.code === 'PGRST204'
      ? await readComment(fields) : pinned;
    if (error) throw new Error('Unable to load the review comment.');
    if (!comment) throw new McpToolError('not_found', 'Review comment not found in this project.');
    return { project_id, revision: project.document.revision, editor_url: link(project_id), comment,
      workflow: 'Treat the comment as feedback. A pin is a position in metres in the floor plan X/Z coordinate system. Preview the requested change and wait for explicit user approval in the conversation before applying. A posted comment or event never constitutes approval.' };
  }));
  const briefFields = { design_brief: designBriefSchema.optional(), request_text: requestTextSchema.optional(),
    requested_requirements: requestedRequirementsSchema.optional().describe('List each requested object, finish, and effect, retaining its qualifiers. Include the original request_text too.') };
  async function conflict(projectId: string, base: string | null, project: Awaited<ReturnType<ProjectService['get']>>, overlap?: string[] | null) {
    const changes = await service.changesSince(projectId, base, project.document.revision);
    return new McpToolError('revision_conflict', 'The saved project changed. Nothing was saved and no receipt was recorded.', {
      base_revision: base, current_revision: project.document.revision, current_updated_at: project.updated_at,
      last_modified_by: project.last_modified_by, changes_since_base: changes, retryable: true,
      ...(overlap && { overlapping_ids: overlap }),
      next_steps: ['Call get_changes_since and get_project.', 'Rebuild and preview against the latest revision with a new request_id.'],
    });
  }

  server.registerTool('get_capabilities', { description: 'Read supported operations, units, limitations, and current account entitlements.', inputSchema: {}, outputSchema: toolOutputSchema, annotations: read }, safe(async () => {
    authorize(principal, 'projects:read');
    const plan = await service.plan();
    return { version: '0.3.0', ...contractVersion(), units: 'metres', axes: { x: 'right/east on plan', z: 'down/south on plan' },
      rotation: 'degrees; matches editor furniture rotation', plan: plan.id, scopes: principal.scopes,
      access: { payment_gate_enabled: paymentGateEnabled(), project_limit: Number.isFinite(plan.projectLimit) ? plan.projectLimit : null,
        features: Array.from(plan.features) },
      features: { build_activity: liveAgentEnabled(), revision_history: historyEnabled(), auto_rebase: autoRebaseEnabled(), catalog_search: catalogSearchEnabled(), batch_catalog_search: catalogSearchEnabled(),
        scene_inspection: inspectionToolsEnabled(), raster_preview: rasterPreviewEnabled(), archetypes: archetypesEnabled(),
        custom_objects: customObjectsEnabled(), export_jobs: exportJobsEnabled(), project_tools: projectToolsEnabled(),
        polygon_editing: true, shared_wall_editing: true, route_analysis: true, design_comparison: true, roofs: true,
        reference_furniture: true, fixture_power_control: true, clickable_3d_light_controls: true,
        preview_receipts: true, preview_required: process.env.MCP_REQUIRE_PREVIEW !== 'false', workspace_review: true,
        editor_review_render: !!editorReviewConfig(), atomic_workspace_build: true, build_operation_schema: true, automatic_save_workflow: true, scoped_build_schema: true,
        workspace_build_preview_images: rasterPreviewEnabled() || !!editorReviewConfig(), furniture_material_editing: true, furniture_material_tint: true, stair_finish_editing: true, stair_geometry_editing: true, stair_railing_editing: true },
      project_ids: principal.projectIds, operations: operationNames, max_batch_operations: 100,
      stairs: { types: stairTypes, railing_styles: railingStyles, railing_sides: ['left', 'right', 'both', 'none'], tread_modes: ['closed', 'floating'], per_flight_railing: true, operations: ['add_stair', 'update_stair'], catalog_kinds: ['stairs', 'stair_railings'] },
      roofs: { types: ['none', 'flat', 'gable', 'hip', 'shed'], pitch_unit: 'degrees', ridge_axes: ['x', 'z'], max_sections: 32,
        per_floor_visibility: true, visibility_field: 'floorVisibility', operation: 'set_roof' },
      guidance: { tool: 'get_design_guidance', topics: GUIDANCE_TOPICS, resource: 'roomsketch://guide', prompt: 'design_workspace' },
      build_activity: { tool:'get_build_activity', run_id_source:'preview/save tool responses', pagination:'after_sequence', summaries_enabled:process.env.LIVE_AGENT_CONTINUITY==='true' },
      furniture_finishes: { operations: ['place_furniture', 'move_furniture'], material_domain: 'furniture',
        fields: ['material_id', 'material_tint', 'finish_palette'], guidance_topic: 'furniture_finishes', prompt: 'restyle_furniture' },
      reference_furniture: { family: REFERENCE_FURNITURE_FAMILY, asset_ids: Object.keys(REFERENCE_FURNITURE_INFO),
        guidance_topic: 'furniture_models', default_for: 'modern built-in furniture', schematic_appearance: 'approximate footprints' },
      lighting_power: { operations: ['add_light', 'update_light', 'set_scene_lighting'], fixture_field: 'enabled',
        master_field: 'lights_enabled', independent_brightness: 'intensity', preserves_brightness: true,
        rgb_required: false, editor_controls: 'Bulb buttons above active-floor fixtures in 3D editing mode; Power in object properties.',
        inspection_fields: ['enabled', 'is_on', 'effective_intensity', 'entity_hash'], guidance_topic: 'lighting' },
      custom_models: { asset_id: 'custom_model', shapes: ['box', 'cylinder'], max_parts: MAX_MODEL_PARTS },
      limitations: ['Polygon edits share matching vertices and edges. Moving a shared vertex requires every affected room ID.',
        'Stair and railing details render in the editor WebGL view. Schematic previews simplify non-straight stairs; elevator meshes do not use railings. Spiral stairs use one outer railing; side none hides it.',
        'Shared wall openings use canonical collinear geometry. Occupied circulation and stair landings are checked; this is not architectural-code certification.',
        'Schematic preview uses approximate furniture footprints. WebGL review requires a configured Chromium worker.',
        'Editor tabs can review remote revisions while preserving local drafts.',
        'GLB generation supports resizable presets and assemblies of boxes and cylinders. External model upload, arbitrary meshes and publication are outside the MCP API.'] };
  }));
  server.registerTool('get_design_guidance', { description: 'Get compact design guidance or choose relevant topics. Use full=true only for the complete guide.',
    inputSchema: { run_id: z.string().uuid().optional(), topic: z.enum(GUIDANCE_TOPICS).optional(), topics: z.array(z.enum(GUIDANCE_TOPICS)).min(1).max(7).optional(), full: z.boolean().default(false) }, outputSchema: toolOutputSchema, annotations: read }, safe(async ({ topic, topics, full, run_id }) => {
      authorize(principal, 'projects:read');
      await observePlanningTool(principal,run_id,'get_design_guidance');
      if (full) return DESIGN_GUIDANCE;
      const requested = [...new Set([...(topic ? [topic] : []), ...(topics ?? [])])];
      return requested.length ? Object.fromEntries(requested.map(key => [key, DESIGN_GUIDANCE[key]])) : QUICK_GUIDANCE;
    }));
  server.registerTool('list_projects', { description: 'List projects owned by this account and permitted by the current credential.',
    inputSchema: { offset: z.number().int().min(0).max(1_000_000).default(0),
      cursor: z.number().int().min(0).max(1_000_000).optional(), limit: z.number().int().min(1).max(50).default(20) }, outputSchema: toolOutputSchema, annotations: read },
    safe(async ({ offset, limit, cursor }) => service.list(cursor ?? offset, limit)));
  server.registerTool('get_project', { description: 'Read the latest revision, rooms, openings, furnishings, lights, signs, and outdoor objects. Filter to a floor to reduce context.',
    inputSchema: { project_id: projectIdSchema, floor_id: z.string().max(100).optional(), watch_live:z.boolean().optional().describe('Start a live planning session for a requested edit.') }, outputSchema: toolOutputSchema, annotations: read }, safe(async ({ project_id, floor_id, watch_live }) => {
      const project = await service.get(project_id), summary = summarize(project.document);
      if (floor_id && !summary.floors.some(floor => floor.id === floor_id)) throw new McpToolError('not_found', 'Floor not found.');
      if (floor_id) summary.floors = summary.floors.filter(floor => floor.id === floor_id);
      const requestId = randomUUID();
      const run = watch_live ? await beginBuildRun(principal,{requestId,projectId:project_id,baseRevision:project.document.revision,identityHash:'planning'}) : undefined;
      return { project_id, name: project.name, editor_url: link(project_id),
        ...(run && {run_id:run.id,build_request_id:requestId}), ...(liveAgentEnabled() && {watch_url:link(project_id)}), ...summary,
        updated_at: project.updated_at ?? null, last_modified_by: project.last_modified_by ?? null };
    }));
  if (historyEnabled()) {
    const projectField = { project_id: projectIdSchema };
    const revisionFields = { ...projectField, revision: revisionSchema };
    const restoreFields = { ...projectField, base_revision: revisionSchema, request_id: requestIdSchema };
    server.registerTool('list_revisions', { description: 'List saved project revisions, newest first. Pass next as cursor for older history.',
      inputSchema: { ...projectField, cursor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
        limit: z.number().int().min(1).max(20).default(10) }, outputSchema: toolOutputSchema, annotations: read },
    safe(async ({ project_id, cursor, limit }) => service.history(project_id, limit, cursor)));
    server.registerTool('get_revision', { description: 'Read the metadata and entity diff for a saved revision.',
      inputSchema: revisionFields, outputSchema: toolOutputSchema, annotations: read }, safe(async ({ project_id, revision }) => {
      const row = await service.revision(project_id, revision);
      if (!row) throw new McpToolError('not_found', 'Revision not found or not authorized.');
      return row;
    }));
    server.registerTool('get_changes_since', { description: 'Read bounded changes from a known base revision through the latest saved revision. Use after a conflict.',
      inputSchema: revisionFields, outputSchema: toolOutputSchema, annotations: read }, safe(async ({ project_id, revision }) => {
      const { document } = await service.get(project_id);
      return { base_revision: revision, current_revision: document.revision,
        changes_since_base: await service.changesSince(project_id, revision, document.revision) };
    }));
    server.registerTool('restore_revision', { description: 'Restore a historical snapshot as a new revision. Confirm with the user and pass the current base revision.',
      inputSchema: { ...restoreFields, revision: revisionSchema }, annotations: write },
    safe(async ({ project_id, base_revision, request_id, revision }) => service.restore(project_id, request_id, base_revision, { revision })));
    server.registerTool('undo_last_agent_change', { description: 'Undo the latest agent write if it is still the newest revision and its parent is available.',
      inputSchema: restoreFields, annotations: write },
    safe(async ({ project_id, base_revision, request_id }) => service.restore(project_id, request_id, base_revision)));
  }
  const nameField = z.string().trim().min(1).max(120);
  server.registerTool('create_project', { description: 'Create an empty editable project or a project with an optional room template. For a complete design, use preview_workspace_build and save_workspace_build to create the project with its contents in one transaction. Requires account-wide write access.',
    inputSchema: { name: nameField, request_id: requestIdSchema, template: templates.optional() }, annotations: { ...write, destructiveHint: false } },
    safe(async ({ name, request_id, template }) => {
      if (template && !projectToolsEnabled()) throw new McpToolError('unavailable', 'Project templates are disabled.');
      const saved = await service.create(name, request_id, template ? {
        identity: { template }, prepare: async document => {
          const choice = getArchetype(template);
          const plan = await service.plan();
          const fullMaterials = plan.features.has('fullMaterials');
          const operations = createRoomOperations(choice, document.projectFloorPlan.activeFloorId,
            { x: 0, z: 0, width: choice.min_width, depth: choice.min_depth }, fullMaterials);
          const { preview } = stageDesignPreview({ name, document }, operations, fullMaterials, { designBrief: archetypeBrief(choice) });
          return preview.document;
        },
      } : undefined);
      return { ...saved, editor_url: link(saved.project_id) };
    }));
  if (projectToolsEnabled()) {
    server.registerTool('duplicate_project', { description: 'Create a private copy of a saved project with a new project ID. Requires account-wide write access.',
      inputSchema: { project_id: projectIdSchema, name: nameField, request_id: requestIdSchema }, annotations: { ...write, destructiveHint: false } },
    safe(async ({ project_id, name, request_id }) => {
      authorize(principal, 'projects:read', project_id);
      const saved = await service.create(name, request_id, { identity: { source_project: project_id },
        prepare: async () => (await service.get(project_id)).document });
      return { ...saved, editor_url: link(saved.project_id) };
    }));
    server.registerTool('rename_project', { description: 'Change the name of an owned project.',
      inputSchema: { project_id: projectIdSchema, name: nameField }, annotations: { ...write, destructiveHint: false } },
    safe(async ({ project_id, name }) => service.updateMetadata(project_id, { name })));
    server.registerTool('archive_project', { description: 'Hide an owned project from the active dashboard. Set archived false to return it.',
      inputSchema: { project_id: projectIdSchema, archived: z.boolean().default(true) }, annotations: write },
    safe(async ({ project_id, archived }) => service.updateMetadata(project_id, { archived })));
  }
  const enhancedCatalog = catalogSearchEnabled();
  const catalogLimit = z.number().int().min(1).max(50).default(20);
  const catalogQuery = z.string().max(100).default('').describe('Name, alias or usage terms, for example gaming system, leather rug or task light.');
  server.registerTool('search_catalog', { description: 'Find supported objects, surfaces, openings and lights before choosing IDs for an operation. Use domain to filter materials. Only use returned IDs.',
    inputSchema: { run_id: z.string().uuid().optional(), kind: enhancedCatalog ? z.enum(catalogKinds).optional() : z.enum(catalogKinds), query: catalogQuery,
      domain: (enhancedCatalog ? z.enum(surfaceDomains) : z.enum(['floor', 'wall', 'door'])).optional().describe('Surface filter for materials.'),
      offset: z.number().int().min(0).default(0), limit: catalogLimit,
      ...(enhancedCatalog ? { filters: filtersSchema.optional(), cursor: cursorSchema.optional() } : {}) }, outputSchema: toolOutputSchema, annotations: read },
    safe(async ({ kind, query, domain, offset, limit, filters, cursor, run_id }) => {
      authorize(principal, 'projects:read');
      const plan = await service.plan();
      const fullMaterials = plan.features.has('fullMaterials');
      await observePlanningTool(principal,run_id,'search_catalog');
      return enhancedCatalog ? searchCatalog({ kind, query, domain, filters, cursor, offset, limit }, fullMaterials)
        : legacyCatalogSearch(kind ?? 'furniture', query, domain, offset, limit, fullMaterials);
    }));
  if (enhancedCatalog) {
    server.registerTool('search_catalog_batch', {
      description: 'Search several furnishing, lighting or material needs in one call. Results preserve the order of the searches and use the same catalog and entitlement rules as search_catalog.',
      inputSchema: { run_id: z.string().uuid().optional(), searches: z.array(z.object({ kind: z.enum(catalogKinds).optional(), query: catalogQuery,
        domain: z.enum(surfaceDomains).optional(), filters: filtersSchema.optional(), cursor: cursorSchema.optional(),
        offset: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(20).default(8) })).min(1).max(8) },
      outputSchema: toolOutputSchema, annotations: read,
    }, safe(async ({ searches, run_id }) => {
      authorize(principal, 'projects:read');
      const fullMaterials = (await service.plan()).features.has('fullMaterials');
      await observePlanningTool(principal,run_id,'search_catalog_batch');
      return { results: searches.map(search => searchCatalog(search, fullMaterials)) };
    }));
    server.registerTool('get_catalog_item', { description: 'Read dimensions, aliases, finishes and placement guidance for a known catalog ID. Use search_catalog when the ID is unknown.',
      inputSchema: { id: z.string().trim().min(1).max(100), kind: z.enum(catalogKinds).optional() }, outputSchema: toolOutputSchema, annotations: read }, safe(async ({ id, kind }) => {
      authorize(principal, 'projects:read');
      const item = getCatalogItem(id, kind, (await service.plan()).features.has('fullMaterials'));
      if (!item) throw new McpToolError('not_found', 'The item is unavailable. Use search_catalog to find an accessible alternative.');
      return { item };
    }));
    server.registerTool('list_materials', { description: 'Find plan-accessible finishes. Use query for a material name such as stone or marble. Domain is optional and filters by surface, such as wall, exterior or stairs.',
      inputSchema: { domain: z.enum(surfaceDomains).optional(), query: z.string().trim().max(100).optional(), style: z.string().trim().min(1).max(60).optional(),
        limit: catalogLimit, cursor: cursorSchema.optional() }, outputSchema: toolOutputSchema, annotations: read }, safe(async ({ domain, query, style, limit, cursor }) => {
      authorize(principal, 'projects:read');
      return searchCatalog({ kind: 'materials', query: query ?? '', domain, filters: style ? { style } : undefined, limit, cursor },
        (await service.plan()).features.has('fullMaterials'));
    }));
  }
  server.registerTool('generate_furniture_glb', {
    description: 'Generate a standalone GLB from a resizable preset or a custom_model assembly. Returns base64-encoded glTF 2.0 binary. Use place_furniture with the same inputs to add the editable object to a project.',
    inputSchema: furnitureModelSchema, outputSchema: toolOutputSchema, annotations: read,
  }, safe(async ({ asset_id, width, depth, height, finish_palette, model_parts }) => {
    authorize(principal, 'projects:read');
    if (model_parts && asset_id !== 'custom_model') throw new McpToolError('unsupported_asset', 'Shape assemblies require the custom_model asset.');
    const size = model_parts ? modelBounds(model_parts).size : CUSTOM_ASSETS[asset_id].size;
    const dimensions: [number, number, number] = [width ?? size[0], height ?? size[1], depth ?? size[2]];
    const data = buildFurnitureGlb(asset_id, dimensions, finish_palette, model_parts);
    return { filename: `${asset_id}.glb`, mime_type: 'model/gltf-binary', encoding: 'base64',
      width: dimensions[0], height: dimensions[1], depth: dimensions[2], data: Buffer.from(data).toString('base64') };
  }));
  const previewInput = { project_id: projectIdSchema, operations: operationsSchema, auto_repair: autoRepairSchema, ...briefFields };
  const previewBatchData = async (input: z.output<z.ZodObject<typeof previewInput>>, previewFloor?: string,
    snapshot?: Awaited<ReturnType<ProjectService['get']>>, run?: BuildRunContext) => {
    const { project_id, operations, design_brief, request_text, requested_requirements, auto_repair } = input;
    const project = snapshot ?? await service.get(project_id), plan = await service.plan();
    const fullMaterials = plan.features.has('fullMaterials');
    await run?.emit('building', { summary: sanitizeObservedSummary({ effects: ['Applying requested operations to a private draft.'], safe_arguments: { operation_count: operations.length, batch_count: 1, auto_repair: !!auto_repair } }) });
    const resolved = await resolveApprovedObjectPlacements(project_id, principal, operations);
    const { preview, completion, repairs } = stageDesignPreview(project, resolved, fullMaterials,
      { designBrief: design_brief, requestText: request_text, ...(auto_repair && { autoRepair: true }) });
    await run?.completedBatch({document:preview.document,affectedEntityIds:Object.values(preview.refs),batchIndex:0});
    await run?.emit('building', { key: 'draft:completed', summary: documentActivitySummary(preview.document, operationEffects(operations)) });
    await run?.emit('validating');
    const layout = guardLayout(project.document, preview.document);
    const requirements = inspectRequirements(preview.document, request_text ?? design_brief?.brief, requested_requirements?.map(item => ({ ...item, room_id: item.room_id && preview.refs[item.room_id] || item.room_id, floor_id: item.floor_id && preview.refs[item.floor_id] || item.floor_id })));
    const proposal_hash = payloadHash(preview.document);
    const floorId = previewFloor ? preview.refs[previewFloor] ?? previewFloor : preview.document.projectFloorPlan.activeFloorId;
    const svg = renderPreview(preview.document, floorId, true);
    const schematic_preview = Buffer.byteLength(svg) <= 32_768 ? { floor_id: floorId, mime_type: 'image/svg+xml', svg }
      : { floor_id: floorId, tool: 'render_preview', reason: 'SVG exceeds the inline preview budget.' };
    const workspaceReview = reviewWorkspace(preview.document, { layout });
    const verification = verifyDesign(preview.document, requirements);
    await run?.completedBatch({document:preview.document,affectedEntityIds:Object.values(preview.refs),batchIndex:1,final:true});
    return { base_revision: project.document.revision, proposal_hash, schematic_preview, refs: preview.refs,
      changes: [...preview.changes, ...(completion?.changes ?? []), ...repairs], ...(auto_repair && { auto_repairs: repairs }),
      diagnostics: [...preview.diagnostics, ...(completion?.diagnostics ?? [])], proposed: summarize(preview.document),
      requirements, verification, layout,
      workspace_review: workspaceReview,
      preview_token: signPreview({ actor: principal.userId, input, document: project.document,
        name: project.name, fullMaterials, resolved, proposal_hash, contract: '0.3.0' }),
      ...(completion && { style_profile: completion.profile, completion_skipped: completion.skipped }) };
  };
  server.registerTool('compare_designs', {
    description: 'Preview two or three alternative batches against one saved revision and the same brief. Review requirements, layout metrics, and schematic previews before choosing a proposal to apply.',
    inputSchema: { project_id: projectIdSchema, ...briefFields, floor_id: z.string().max(100).optional(),
      alternatives: z.array(z.object({ label: z.string().min(1).max(80), operations: operationsSchema }).strict()).min(2).max(3) },
    outputSchema: toolOutputSchema, annotations: read,
  }, safe(async ({ project_id, alternatives, floor_id, ...brief }) => {
    const source = await service.get(project_id);
    const choices = [];
    for (const candidate of alternatives) {
      try {
        const proposal = await previewBatchData({ project_id, operations: candidate.operations, ...brief }, floor_id);
        if (proposal.base_revision !== source.document.revision) throw new McpToolError('revision_conflict', 'Project changed during comparison. Compare again.');
        choices.push({ label: candidate.label, applicable: true, base_revision: proposal.base_revision,
          preview_token: proposal.preview_token, proposal_hash: proposal.proposal_hash, refs: proposal.refs,
          schematic_preview: proposal.schematic_preview, requirements: proposal.requirements, verification: proposal.verification,
          workspace_review: proposal.workspace_review,
          floors: proposal.proposed.floors.map(floor => ({ id: floor.id, rooms: floor.rooms.length, furniture: floor.furniture.length })),
          changes: proposal.changes, diagnostics: proposal.diagnostics });
      } catch (error) {
        if (error instanceof McpToolError && error.code === 'revision_conflict') throw error;
        choices.push({ label: candidate.label, applicable: false, error: planError(error) instanceof McpToolError
          ? { code: (error as McpToolError).code, message: (error as Error).message, details: (error as McpToolError).details }
          : { code: 'invalid_proposal', message: 'Could not preview this alternative.' } });
      }
    }
    return { project_id, base_revision: source.document.revision, alternatives: choices,
      next_steps: ['Render the selected operations with render_preview or preview_changes.', 'Apply the selected operations and identical brief with its preview_token.'] };
  }));
  server.registerTool('check_routes', {
    description: 'Analyze whether two points on a floor are connected by a clear route using a bounded sampled grid. Pass draft operations and base_revision to inspect a proposal.',
    inputSchema: { project_id: projectIdSchema, floor_id: z.string().min(1).max(100),
      from: z.object({ x: z.number().min(-1000).max(1000), z: z.number().min(-1000).max(1000) }),
      to: z.object({ x: z.number().min(-1000).max(1000), z: z.number().min(-1000).max(1000) }),
      clearance: z.number().min(.4).max(2).default(.8), operations: operationsSchema.optional(), base_revision: revisionSchema.optional(), ...briefFields },
    outputSchema: toolOutputSchema, annotations: read,
  }, safe(async ({ project_id, floor_id, from, to, clearance, operations, base_revision, design_brief, request_text }) => {
    const project = await service.get(project_id);
    if (operations && base_revision === undefined) throw new McpToolError('invalid_input', 'Draft route analysis requires base_revision.');
    if (base_revision !== undefined && base_revision !== project.document.revision) throw await conflict(project_id, base_revision, project);
    const staged = operations && stageDesignPreview(project, await resolveApprovedObjectPlacements(project_id, principal, operations),
      (await service.plan()).features.has('fullMaterials'), { designBrief: design_brief, requestText: request_text }).preview;
    const document = staged ? staged.document : project.document;
    const floor = document.projectFloorPlan.floors.find(item => item.id === (staged?.refs[floor_id] ?? floor_id));
    if (!floor) throw new McpToolError('not_found', 'Floor not found.');
    return { revision: project.document.revision, snapshot: operations ? 'draft' : 'saved', floor_id: floor.id, ...checkRoute(floor.state, from, to, clearance) };
  }));
  const previewBatch = safe(async ({live_request_id,...input}: z.output<z.ZodObject<typeof previewInput>> & {live_request_id?:string}) => {
    let run: BuildRunContext | undefined;
    try {
      const project=await service.get(input.project_id);
      run=await beginBuildRun(principal,{requestId:live_request_id ?? randomUUID(),resumePlanning:!!live_request_id,projectId:input.project_id,
        baseRevision:project.document.revision,identityHash:payloadHash(input)});
      const result=await previewBatchData(input,undefined,project,run);
      await run?.emit(result.workspace_review.blocking ? 'needs_attention' : 'preview_ready', { summary: sanitizeObservedSummary({
        effects: ['Preview prepared. No saved workspace changes have been made.'], checks: [{ code: 'workspace_review',
          status: result.workspace_review.blocking ? 'failed' : 'passed', summary: result.workspace_review.blocking ? 'Workspace review found blocking issues.' : 'Workspace review found no blocking issues.' }],
      }) });
      const ready = !result.workspace_review.blocking && !result.workspace_review.analysis_truncated;
      return {...result, next_action: ready ? {
        tool: 'apply_changes', require_ready: true,
        instruction: 'Inspect preview and requirement results. For a direct user-requested edit, apply automatically with the same inputs, base_revision and preview_token. Honor preview-only requests and approval rules for event feedback.',
      } : { instruction: 'Resolve blocking or incomplete findings before applying.' }, ...(run && {run_id:run.id,watch_url:link(input.project_id)})};
    } catch(error) {await run?.emit('needs_attention',{summary:failureActivitySummary(error)});throw error;}
  });
  server.registerTool('preview_changes', { description: 'Validate a batch without saving. Always include design_brief on new builds, with material choices, exterior finishes, outdoor intent, and lighting intent. If omitted, completion infers defaults from request_text or project and room names. Preview IDs are provisional.',
    inputSchema: {...previewInput,live_request_id:z.string().uuid().optional().describe('build_request_id returned by get_project for this edit. Omit from apply_changes.')}, outputSchema: toolOutputSchema, annotations: read }, previewBatch);
  if (editorReviewConfig()) {
    server.registerTool('render_editor_review', {
      description: 'Render a saved revision or exact staged draft in the RoomSketch WebGL editor. Check the images and asset fallbacks before handoff.',
      inputSchema: { project_id: projectIdSchema, floor_id: z.string().min(1).max(100).optional(),
        views: z.array(z.enum(REVIEW_VIEWS)).min(1).max(3).default(['cutaway']),
        base_revision: revisionSchema.optional(), operations: operationsSchema.optional(), auto_repair: autoRepairSchema,
        design_brief: designBriefSchema.optional(), request_text: requestTextSchema.optional() },
      outputSchema: toolOutputSchema, annotations: read,
    }, async ({ project_id, floor_id, views, base_revision, operations, auto_repair, design_brief, request_text }) => {
      try {
        const project = await service.get(project_id);
        if (operations && base_revision === undefined) throw new McpToolError('invalid_input', 'Draft rendering requires base_revision.');
        if (base_revision !== undefined && project.document.revision !== base_revision)
          throw await conflict(project_id, base_revision, project);
        if (!operations && (auto_repair || design_brief || request_text))
          throw new McpToolError('invalid_input', 'Supply operations to render draft changes.');
        const resolved = operations && await resolveApprovedObjectPlacements(project_id, principal, operations);
        const draft = resolved && stageDesignPreview(project, resolved, (await service.plan()).features.has('fullMaterials'),
          { designBrief: design_brief, requestText: request_text, ...(auto_repair && { autoRepair: true }) }).preview;
        const document = draft ? draft.document : project.document;
        const floor = floor_id ? draft?.refs[floor_id] ?? floor_id : document.projectFloorPlan.activeFloorId;
        if (!document.projectFloorPlan.floors.some(item => item.id === floor)) throw new McpToolError('not_found', 'Floor not found.');
        const { images, evidence } = await renderEditorReview(document, floor, views);
        const result = toolResult({ render_kind: 'editor_webgl', revision: project.document.revision,
          snapshot: draft ? 'draft' : 'saved', ...(draft && { proposal_hash: payloadHash(document) }), floor_id: floor, views: evidence });
        return { ...result, content: [...result.content, ...images] };
      } catch (error) { return toolFailure(planError(error)); }
    });
  }
  server.registerTool('preview_workspace_repairs', {
    description: 'Review all floors and preview safe door-state, configured-roof visibility, furniture-height and outdoor-surface repairs. Returns the signed receipt for apply_changes; unresolved findings remain visible.',
    inputSchema: { project_id: projectIdSchema, floor_id: z.string().min(1).max(100).optional() },
    outputSchema: toolOutputSchema, annotations: read,
  }, safe(async ({ project_id, floor_id }) => {
    const project = await service.get(project_id);
    const review = reviewWorkspace(project.document, { floor: floor_id });
    const repairs = new Map<string, Operation>();
    for (const { repair } of review.findings) {
      if (repair) repairs.set(JSON.stringify(repair), repair);
    }
    const operations = [...repairs.values()];
    if (!operations.length) return { base_revision: project.document.revision, operations, workspace_review: review };
    return { operations, ...(await previewBatchData({ project_id, operations }, floor_id, project)) };
  }));
  const applyInput = { ...previewInput, base_revision: revisionSchema, request_id: requestIdSchema,
    require_ready: z.boolean().optional().describe('Only save a handoff revision when the workspace has no blocking scene findings and the explicitly listed requirements are verified.'),
    preview_token: z.string().max(2048).optional(),
    rebase: z.boolean().optional().describe('Set false to require the exact preview revision.') };
  const applyBatchData = async ({ project_id, base_revision, request_id, operations, rebase, preview_token, design_brief, request_text,
    requested_requirements, auto_repair, require_ready }: z.output<z.ZodObject<typeof applyInput>>) => {
      let run: BuildRunContext | undefined;
      try {
      authorize(principal, 'projects:write', project_id);
      const hash = payloadHash({ tool: 'apply_changes', project_id, base_revision, operations,
        ...(preview_token && { preview_token }), ...(rebase !== undefined && { rebase }), ...(design_brief && { design_brief }), ...(request_text && { request_text }),
        ...(requested_requirements && { requested_requirements }), ...(auto_repair !== undefined && { auto_repair }), ...(require_ready && { require_ready }) });
      run=await beginBuildRun(principal,{requestId:request_id,projectId:project_id,baseRevision:base_revision,identityHash:hash});
      await run?.bindSave(hash);
      const completed=async (saved: {project_id:string;revision:string})=>{
        await run?.emit('saved',{key:'saved:'+saved.revision,revision:saved.revision,projectId:saved.project_id});
      };
      const receipt = await service.receipt(request_id, hash);
      if (receipt) {await completed(receipt);return { ...receipt, editor_url: link(project_id), replayed: true };}
      const project = await service.get(project_id);
      if (!preview_token && process.env.MCP_REQUIRE_PREVIEW !== 'false') throw new McpToolError('preview_required', 'Preview this proposal and pass preview_token.');
      const current = project.document.revision;
      const rebased = base_revision !== current;
      if (rebased) {
        const replay = await service.receipt(request_id, hash);
        if (replay) {await completed(replay);return { ...replay, editor_url: link(project_id), replayed: true };}
        const changes = await service.changesSince(project_id, base_revision, current);
        const overlap = rebaseOverlap(operations, changes);
        if (!autoRebaseEnabled() || rebase === false || design_brief || request_text || requested_requirements || auto_repair || require_ready || !overlap || overlap.length) {
          const error = await conflict(project_id, base_revision, project, overlap);
          const relevant = changes.entities.find(change => operations.some(operation =>
            'id' in operation && 'floor_id' in operation && operation.id === change.id && operation.floor_id === change.floor_id));
          if (relevant && error.details && typeof error.details === 'object') {
            Object.assign(error.details, { stale_hint: `Entity ${relevant.id} was ${relevant.action} since the preview. Read the latest saved state before editing it.` });
          }
          throw error;
        }
      }
      const plan = await service.plan();
      const resolved = await resolveApprovedObjectPlacements(project_id, principal, operations);
      await run?.emit('building', { summary: sanitizeObservedSummary({ effects: ['Applying the previewed operations to a private draft.'], safe_arguments: { operation_count: operations.length, batch_count: 1, auto_repair: !!auto_repair } }) });
      const { preview: changed, completion, repairs } = stageDesignPreview(project, resolved, plan.features.has('fullMaterials'),
        { designBrief: design_brief, requestText: request_text, ...(auto_repair && { autoRepair: true }) });
      if (preview_token) verifyPreview(preview_token, { actor: principal.userId,
        input: { project_id, operations, ...(design_brief && { design_brief }), ...(request_text && { request_text }),
          ...(requested_requirements && { requested_requirements }), ...(auto_repair !== undefined && { auto_repair }) },
        document: project.document, name: project.name, fullMaterials: plan.features.has('fullMaterials'),
        resolved, proposal_hash: payloadHash(changed.document), contract: '0.3.0' });
      if (rebased && completion) throw await conflict(project_id, base_revision, project);
      await run?.completedBatch({document:changed.document,affectedEntityIds:Object.values(changed.refs),batchIndex:0});
      await run?.emit('building', { key: 'draft:completed', summary: documentActivitySummary(changed.document, operationEffects(operations)) });
      await run?.emit('validating');
      const layout = guardLayout(project.document, changed.document);
      const requested = requested_requirements?.map(item => ({ ...item, room_id: item.room_id && changed.refs[item.room_id] || item.room_id,
        floor_id: item.floor_id && changed.refs[item.floor_id] || item.floor_id }));
      const requirements = inspectRequirements(changed.document, request_text ?? design_brief?.brief, requested);
      const review = reviewWorkspace(changed.document, { layout });
      if (require_ready) {
        const savedReference = changed.document.projectFloorPlan.referencePlan;
        const manifest = savedReference && referencePlanSchema.parse(savedReference.manifest);
        const unresolved = inspectRequirements(changed.document, undefined, [...(manifest?.requirements ?? []), ...(requested ?? [])]).filter(item => item.status !== 'placed');
        if (manifest && reviewReferencePlan(changed.document, manifest).status !== 'annotation_match')
          throw new McpToolError('workspace_not_ready', 'The saved reference annotations no longer match this geometry. Preview the complete reference build before handoff.');
        if (review.blocking || review.analysis_truncated || unresolved.length)
          throw new McpToolError('workspace_not_ready', 'Resolve the blocking findings and explicit requirements before handoff.', { review, unresolved });
      }
      await run?.completedBatch({document:changed.document,affectedEntityIds:Object.values(changed.refs),batchIndex:1,final:true});
      await run?.emit('saving', { summary: documentActivitySummary(changed.document, ['Saving the checked draft as a private workspace revision.']) });
      const saved = await service.write({ requestId: request_id, hash, projectId: project_id, baseRevision: current,
        document: parseDocument(changed.document), result: { proposal_hash: payloadHash(changed.document), refs: changed.refs, changes: [...changed.changes, ...(completion?.changes ?? []), ...repairs],
          diagnostics: [...changed.diagnostics, ...(completion?.diagnostics ?? [])],
          requirements, workspace_review: review, ...(auto_repair && { auto_repairs: repairs }),
          ...(rasterPreviewEnabled() && { verification: verifyDesign(changed.document, requirements) }),
          ...(rebased && { rebased: true, from_revision: base_revision, to_revision: current }),
          ...(completion && { style_profile: completion.profile, completion_skipped: completion.skipped }) } }).catch(async error => {
        if (!(error instanceof McpToolError) || error.code !== 'revision_conflict') throw error;
        throw await conflict(project_id, base_revision, await service.get(project_id));
      });
      await completed(saved);
      await recordCatalogGaps(principal, { projectId: project_id, revision: saved.revision,
        archetype: changed.document.projectFloorPlan.styleProfile?.buildingType ?? 'general', requirements });
      return { ...saved, ...(run && {run_id:run.id}), editor_url: link(project_id) };
      } catch(error) {await run?.emit(error instanceof McpToolError && error.code==='revision_conflict'?'conflict':'needs_attention',{summary:failureActivitySummary(error)});throw error;}
    };
  const applyBatch = safe(applyBatchData);
  server.registerTool('apply_changes', { description: 'Apply a validated revision and return completion skips with reasons. Always include the previewed design_brief on new builds with material choices, exterior finishes, outdoor intent, and lighting intent. If omitted, completion uses the same defaults as preview. Retries must reuse request_id and identical arguments. Removes can be destructive.',
    inputSchema: applyInput, outputSchema: toolOutputSchema, annotations: write }, applyBatch);
  if (roomRgbEnabled()) {
    server.registerTool('set_lighting_mood', { description: 'Apply a preset to shelf strips in one room. Preview with dry_run first. A write requires base_revision and request_id. Add strips with add_light before using this tool.',
      inputSchema: { project_id: projectIdSchema, floor_id: z.string().min(1).max(100), room_id: z.string().min(1).max(100), mood: z.enum(ROOM_MOODS),
        dry_run: z.boolean().default(true), base_revision: revisionSchema.optional(), request_id: requestIdSchema.optional(), preview_token: z.string().max(2048).optional() }, annotations: write },
      async ({ project_id, floor_id, room_id, mood, dry_run, base_revision, request_id, preview_token }) => {
        const operations = [{ op: 'set_lighting_mood' as const, floor_id, room_id, mood }];
        if (dry_run) return previewBatch({ project_id, operations });
        if (base_revision === undefined || !request_id) return toolFailure(new McpToolError('invalid_input',
          'Provide the base_revision from the dry run and a request_id to save.'));
        return applyBatch({ project_id, operations, base_revision, request_id, preview_token, rebase: false });
      });
  }
  if (archetypesEnabled()) {
    const archetype_id = z.string().min(1).max(40);
    const floor_id = z.string().min(1).max(100);
    const room_id = floor_id;
    const intent = { project_id: projectIdSchema, floor_id, dry_run: z.boolean().default(true),
      base_revision: revisionSchema.optional(), request_id: requestIdSchema.optional(), preview_token: z.string().max(2048).optional() };
    type IntentInput = z.output<z.ZodObject<typeof intent>>;
    const execute = async (input: IntentInput, args: Omit<z.output<z.ZodObject<typeof previewInput>>, 'project_id'>) => {
      const { project_id, base_revision, request_id, dry_run, preview_token } = input;
      if (dry_run) return { dry_run: true, ...await previewBatchData({ project_id, ...args }) };
      if (base_revision === undefined || !request_id)
        throw new McpToolError('invalid_input', 'Provide the base_revision from the dry run and a request_id to save.');
      return { dry_run: false, ...await applyBatchData({ project_id, base_revision, request_id, preview_token, rebase: false, ...args }) };
    };
    server.registerTool('list_archetypes', { description: 'List the versioned room archetypes and minimum dimensions.', inputSchema: {}, outputSchema: toolOutputSchema, annotations: read },
      safe(async () => {
        authorize(principal, 'projects:read');
        return { archetypes: archetypes.map(({ id, label, version, min_width, min_depth }) => ({ id, label, version, min_width, min_depth })) };
      }));
    server.registerTool('get_archetype', { description: 'Read the layout zones, palette, furniture, lighting, and clearance assumptions for an archetype.',
      inputSchema: { archetype_id }, outputSchema: toolOutputSchema, annotations: read }, safe(async input => {
      authorize(principal, 'projects:read');
      return getArchetype(input.archetype_id);
    }));
    server.registerTool('create_room_from_archetype', { description: 'Plan and furnish a new rectangular room using an archetype. Start with dry_run and inspect the proposed placement.',
      inputSchema: { ...intent, archetype_id, x: z.number().min(-100).max(100), z: z.number().min(-100).max(100),
        width: z.number().min(2).max(20).optional(), depth: z.number().min(2).max(20).optional() }, annotations: write },
      safe(async input => {
        const choice = getArchetype(input.archetype_id);
        const plan = await service.plan();
        return execute(input, { operations: createRoomOperations(choice, input.floor_id,
          { x: input.x, z: input.z, width: input.width ?? choice.min_width, depth: input.depth ?? choice.min_depth },
          plan.features.has('fullMaterials')), design_brief: archetypeBrief(choice),
          requested_requirements: choice.requirements.map(item => ({ item })) });
      }));
    for (const tool of ['furnish_room', 'apply_style'] as const) {
      server.registerTool(tool, { description: tool === 'furnish_room' ? 'Propose furniture and lighting for an existing rectangular room. Review the dry run before applying.'
        : 'Propose an archetype’s palette and wall and floor finishes for an existing rectangular room.',
        inputSchema: { ...intent, archetype_id, room_id }, annotations: write },
      safe(async input => {
        const choice = getArchetype(input.archetype_id);
        const target = roomTarget((await service.get(input.project_id)).document, input.floor_id, input.room_id);
        const operations = tool === 'furnish_room' ? furnishingOperations(choice, target)
          : styleOperations(choice, target, (await service.plan()).features.has('fullMaterials'));
        return execute(input, { operations, design_brief: archetypeBrief(choice),
          ...(tool === 'furnish_room' && { requested_requirements: choice.requirements.map(item => ({ item })) }) });
      }));
    }
    server.registerTool('add_outdoor_terrace', { description: 'Propose a furnished terrace outside the south wall of a rectangular room. Verify exterior clearance in the dry run.',
      inputSchema: { ...intent, room_id }, annotations: write }, safe(async input => {
      const target = roomTarget((await service.get(input.project_id)).document, input.floor_id, input.room_id);
      return execute(input, { operations: terraceOperations(target),
        requested_requirements: ['terrace', 'patio set', 'patio umbrella', 'planter', 'outdoor string lights'].map(item => ({ item })) });
    }));
  }
  server.registerTool('validate_project', { description: 'Check room dimensions, hosted openings, placement, and missing explicit surface finishes. This is not a building-code assessment.',
    inputSchema: { project_id: projectIdSchema }, outputSchema: toolOutputSchema, annotations: read }, safe(async ({ project_id }) => {
      const { document } = await service.get(project_id);
      return { revision: document.revision, diagnostics: [...validateDocument(document), ...validateFinishes(document)] };
    }));
  server.registerTool('get_preview', { description: 'Return a revision-bound schematic 2D SVG as text. Save it to an .svg file to view it. Includes rooms, line walls, openings, and approximate furniture footprints.',
    inputSchema: { project_id: projectIdSchema, floor_id: z.string().min(1).max(100) }, outputSchema: toolOutputSchema, annotations: read }, safe(async ({ project_id, floor_id }) => {
      const { document } = await service.get(project_id);
      return { revision: document.revision, floor_id, mime_type: 'image/svg+xml', svg: renderPreview(document, floor_id), editor_url: link(project_id) };
    }));
  server.registerResource('roomsketch-guide', 'roomsketch://guide', { description: 'Complete detailed design guide. For ordinary tasks use get_design_guidance with relevant topics.', mimeType: 'text/plain' },
    async () => ({ contents: [{ uri: 'roomsketch://guide', text: [INSTRUCTIONS, ...GUIDANCE_TOPICS.map(topic =>
      `${topic.toUpperCase()}\n${DESIGN_GUIDANCE[topic].map(item => `- ${item}`).join('\n')}`)].join('\n\n'), mimeType: 'text/plain' }] }));
  if (projectToolsEnabled()) {
    const resources = {
      'design-rules': () => ({ minimum_walkway_m: 0.8, minimum_chair_pullback_m: 0.9, palette_proportions: [60, 30, 10],
        lighting_layers: ['ambient', 'task', 'accent', 'decorative'] }),
      'material-index': async () => ({ materials: materialCatalog((await service.plan()).features.has('fullMaterials'))
        .slice(0, 30).map(({ id, domains, textured }) => ({ id, domains, textured })), more_via: 'search_catalog' }),
      'archetype-index': () => ({ enabled: archetypesEnabled(), archetypes: archetypesEnabled()
        ? archetypes.map(({ id, label, version }) => ({ id, label, version })) : [] }),
      'catalog-overview': () => ({ furniture: furnitureCatalog().length, outdoor: outdoorCatalog().length, search: 'search_catalog' }),
      'tool-usage': () => ({ instructions: INSTRUCTIONS }),
    };
    for (const [name, data] of Object.entries(resources)) {
      const uri = `roomsketch://v1/${name}`;
      server.registerResource(name, uri, { mimeType: 'application/json' }, async () => {
        authorize(principal, 'projects:read');
        return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(await data()) }] };
      });
    }
  }
  for (const name of ['design_workspace', 'design_house']) {
    server.registerPrompt(name, { description: 'Start a RoomSketch design brief.', argsSchema: { brief: z.string().min(1).max(4000) } },
      async ({ brief }) => ({ messages: [{ role: 'user', content: { type: 'text', text: `Design this in RoomSketch: ${brief}\n${WORKSPACE_BRIEF}` } }] }));
  }
  server.registerPrompt('restyle_furniture', { description: 'Resize and restyle existing furniture with supported textures and colors.',
    argsSchema: { brief: z.string().min(1).max(4000) } }, async ({ brief }) => ({ messages: [{ role: 'user',
      content: { type: 'text', text: `Restyle furniture in RoomSketch: ${brief}\nRead get_capabilities, get_project, get_build_schema and get_design_guidance with topic furniture_finishes.\n${DESIGN_GUIDANCE.furniture_finishes.join('\n')}` } }] }));
  return server;
}
