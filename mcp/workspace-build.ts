import { z } from 'zod';
import type { DesignDocument } from './document';
import { designBriefSchema } from './design-completion';
import { requestedRequirementsSchema, inspectRequirements } from './design-requirements';
import { McpToolError } from './errors';
import { guardLayout } from './layout-guard';
import { operationsSchema } from './schemas';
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

const buildSchema = z.object({
  batches: z.array(operationsSchema).min(1).max(5),
  design_brief: designBriefSchema.optional(),
  requested_requirements: requestedRequirementsSchema.optional(),
  auto_repair: z.boolean().default(false),
}).strict();

export function parseWorkspaceBuild(json: string) {
  let input: unknown;
  try { input = JSON.parse(json); }
  catch { throw new McpToolError('invalid_input', 'build_json must contain valid JSON.'); }
  const build = buildSchema.safeParse(input);
  if (!build.success) throw new McpToolError('invalid_input', 'The workspace build contains invalid arguments.',
    build.error.issues.slice(0, 20).map(({ path, message }) => ({ path, message })));
  return build.data;
}

const buildFields = {
  name: z.string().trim().min(1).max(120).optional().describe('Name for a new private project. Omit when editing an existing project.'),
  project_id: projectIdSchema.optional(),
  base_revision: revisionSchema.optional().describe('Required for existing projects. Use the saved revision from get_project.'),
  request_id: requestIdSchema,
  build_json: z.string().min(2).max(180_000).describe('JSON with batches of up to 100 operations each, plus optional design_brief, requested_requirements and auto_repair. Use the reference ground for the first floor.'),
};
type BuildInput = z.output<z.ZodObject<typeof buildFields>>;

export function registerWorkspaceBuildTools(server: McpServer, service: ProjectService, principal: McpPrincipal, origin: string) {
  function checkTarget(input: BuildInput) {
    authorize(principal, 'projects:write', input.project_id);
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

  server.registerTool('preview_workspace_build', {
    description: 'Validate a complete private workspace build, including multiple floors and fit-out batches. Start here for new designs. This call stages the design without creating a project. Send the same arguments and returned preview_token to save_workspace_build.',
    inputSchema: buildFields, outputSchema: toolOutputSchema, annotations: { readOnlyHint: true, idempotentHint: true },
  }, async input => {
    try {
      checkTarget(input);
      const result = await stage(input);
      return toolResult({ ready: result.ready, proposal_hash: result.proposal_hash,
        preview_token: signPreview(result.binding), workspace_review: result.review,
        requirements: result.requirements, auto_repairs: result.repairs,
        floors: result.document.projectFloorPlan.floors.map(floor => ({
          label: floor.label, rooms: floor.state.rooms.length + floor.state.closedShapes.filter(shape => !shape.cutout?.enabled).length,
          stairs: floor.state.stairs.length, furniture: floor.state.furniture.length,
        })) });
    } catch (error) { return toolFailure(planError(error)); }
  });

  server.registerTool('save_workspace_build', {
    description: 'Save the entire previewed workspace as one private revision using the same arguments and preview_token. A blocked build leaves the existing project and project list unchanged. The editor URL is returned after the save commits.',
    inputSchema: { ...buildFields, preview_token: z.string().min(1).max(2048) }, outputSchema: toolOutputSchema,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
  }, async ({ preview_token, ...input }) => {
    try {
      checkTarget(input);
      const hash = payloadHash({ tool: 'save_workspace_build', input, preview_token });
      const receipt = await service.receipt(input.request_id, hash);
      const done = (saved: { project_id: string; revision: string }) =>
        ({ ...saved, editor_url: origin + '/projects/' + encodeURIComponent(saved.project_id) });
      if (receipt) return toolResult({ ...done(receipt), replayed: true });
      const result = await stage(input);
      verifyPreview(preview_token, result.binding);
      if (!result.ready) throw new McpToolError('workspace_not_ready', 'Resolve blocking findings and explicit requirements before saving.',
        { review: result.review, unresolved: result.unresolved });
      const saved = await service.write({ requestId: input.request_id, hash, projectId: input.project_id ?? randomUUID(),
        name: input.name, create: !input.project_id, baseRevision: input.base_revision ?? null, document: result.document,
        result: { proposal_hash: result.proposal_hash, refs: result.refs, requirements: result.requirements,
          workspace_review: result.review, auto_repairs: result.repairs } });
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

// Cross-batch references use the same fields as the single-batch API.
function resolveReferences(value: unknown, refs: Map<string, string>, field?: string): unknown {
  if (typeof value === 'string' && field && /^(floor_id|destination_floor_id|room_id|wall_id|id|targetId|affected_room_ids)$/.test(field))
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
  const layout = guardLayout(project.document, document);
  const review = reviewWorkspace(document, { layout });
  const requested = requestedRequirementsSchema.optional().parse(resolveReferences(build.requested_requirements, refs));
  const requirements = requested?.length ? inspectRequirements(document, undefined, requested) : [];
  const unresolved = requirements.filter(item => item.status !== 'placed');
  return { document, refs: Object.fromEntries(refs), review, requirements, repairs,
    ready: !review.blocking && !review.truncated && !unresolved.length, unresolved };
}
