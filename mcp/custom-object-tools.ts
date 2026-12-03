import 'server-only';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { adminClient, authorize, hashToken, type McpPrincipal } from './auth';
import { compileCustomSpec, customObjectPreview, customObjectsEnabled, customSpecFields, proposalIdSchema, readCustomProposal,
  signCustomProposal, type CustomProposal, type CustomSpec } from './custom-object-spec';
import { McpToolError } from './errors';
import { projectIdSchema, type Operation } from './schemas';
import { getEntitlements } from '@/lib/entitlements';
import { toolFailure, toolResult } from './tool-response';

const assetIdSchema = z.string().regex(/^custom-[0-9a-f-]{36}$/).refine(value => z.uuid().safeParse(value.slice(7)).success);

async function ownedProject(userId: string, projectId: string) {
  const { data, error } = await adminClient().from('projects').select('name').eq('id', projectId).eq('user_id', userId).maybeSingle();
  if (error) throw new McpToolError('unavailable', 'Project storage is unavailable.');
  if (!data) throw new McpToolError('not_found', 'Project not found or not authorized.');
  return String(data.name);
}

async function assetVersion(projectId: string, id: string) {
  const { data, error } = await adminClient().from('project_custom_objects').select('version,spec,triangle_count')
    .eq('project_id', projectId).eq('id', id).is('archived_at', null).maybeSingle();
  if (error) throw new McpToolError('unavailable', 'Custom object storage is unavailable.');
  if (!data) throw new McpToolError('not_found', 'No active custom object with this ID belongs to the project.');
  return { ...data, spec: data.spec as CustomSpec };
}

export async function reviewCustomProposal(userId: string, token: string, approve: boolean) {
  const proposal = readCustomProposal(token);
  if (proposal.user_id !== userId) throw new McpToolError('not_found', 'Proposal not found for this RoomSketch account.');
  const project = await ownedProject(userId, proposal.project_id);
  const replaces = proposal.replaces_id ? await assetVersion(proposal.project_id, proposal.replaces_id) : null;
  const { triangleCount } = compileCustomSpec(proposal.spec);
  if (approve) {
    const { data, error } = await adminClient().rpc('mcp_approve_custom_object', {
      p_id: proposal.id, p_project_id: proposal.project_id, p_user_id: userId, p_token_id: proposal.token_id,
      p_proposal_hash: hashToken(token), p_expires_at: new Date(proposal.expires_at * 1000).toISOString(),
    });
    if (error) throw new McpToolError('unavailable', 'Custom object approval storage is unavailable.');
    if (!data) throw new McpToolError('invalid_proposal', 'The proposal expired or its assistant connection was revoked.');
  }
  return { name: proposal.spec.name, intent: proposal.spec.intent, project, dimensions: proposal.spec.dimensions,
    triangle_count: triangleCount, preview_svg: customObjectPreview(proposal.spec),
    ...(replaces && { replaces: { name: replaces.spec.name, version: replaces.version } }),
    status: approve ? 'approved' as const : 'awaiting_confirmation' as const };
}

function checkProposalPrincipal(proposal: CustomProposal, principal: McpPrincipal) {
  authorize(principal, 'projects:write', proposal.project_id);
  if (proposal.user_id !== principal.userId || proposal.token_id !== principal.tokenId)
    throw new McpToolError('not_found', 'The proposal belongs to a different assistant connection.');
}

function placement(spec: CustomSpec, assetId: string) {
  return { asset_id: assetId, label: spec.name, status: 'custom' as const, dimensions: spec.dimensions,
    placement: { op: 'place_furniture', asset_id: assetId } };
}

async function requireCustomGlbPlan(userId: string) {
  const plan = await getEntitlements(adminClient(), userId);
  if (!plan.features.has('glbImport')) throw new McpToolError('plan_limit', 'Project custom GLB assets require a plan with custom GLB access.');
}

/** Resolve a library ID to the server-owned spec before running editor operations. */
export async function resolveApprovedObjectPlacements(projectId: string, principal: McpPrincipal, operations: Operation[]): Promise<Operation[]> {
  const requested = operations.flatMap(operation => operation.op === 'place_furniture' && operation.asset_id.startsWith('custom-') ? [operation.asset_id] : []);
  if (!requested.length) return operations;
  if (!customObjectsEnabled()) throw new McpToolError('unavailable', 'Project custom GLB assets are disabled.');
  authorize(principal, 'projects:read', projectId);
  await ownedProject(principal.userId, projectId);
  await requireCustomGlbPlan(principal.userId);
  const ids = [...new Set(requested.map(assetId => {
    if (!assetIdSchema.safeParse(assetId).success) throw new McpToolError('invalid_input', 'Use a custom asset ID returned by RoomSketch.');
    return assetId.slice(7);
  }))];
  const { data, error } = await adminClient().from('project_custom_objects').select('id,spec').eq('project_id', projectId).is('archived_at', null).in('id', ids);
  if (error) throw new McpToolError('unavailable', 'Custom object storage is unavailable.');
  const specs = new Map(data.map(row => [row.id as string, row.spec as CustomSpec]));
  return operations.map(operation => {
    if (operation.op !== 'place_furniture' || !operation.asset_id.startsWith('custom-')) return operation;
    if ([operation.width, operation.height, operation.depth, operation.finish_palette, operation.model_parts,
      operation.model_label, operation.rug_finish, operation.material_id, operation.material_tint].some(value => value !== undefined)) {
      throw new McpToolError('invalid_input', 'Place the approved spec as reviewed. Submit a new proposal to modify its parts, dimensions, or finishes.');
    }
    const spec = specs.get(operation.asset_id.slice(7));
    if (!spec) throw new McpToolError('not_found', 'The approved custom object was not found in this project.');
    return { ...operation, asset_id: 'custom_model', model_label: spec.name, model_parts: spec.parts,
      width: spec.dimensions.w, height: spec.dimensions.h, depth: spec.dimensions.d, finish_palette: spec.palette };
  });
}

function customWriteError(error: { message: string } | null) {
  if (error?.message === 'approval_required') throw new McpToolError('approval_required', 'Ask the project owner to approve the exact proposal in RoomSketch.');
  if (error?.message === 'unauthorized' || error?.message === 'not_found') throw new McpToolError('not_found', 'Asset, project or connection no longer authorized.');
  if (error?.message === 'custom_asset_limit') throw new McpToolError('document_limit', 'The project has reached its custom object or version limit.');
  if (error?.message === 'custom_asset_changed') throw new McpToolError('entity_changed', 'A newer asset version exists. Review its ID before proceeding.');
  throw new McpToolError('unavailable', 'Custom object storage is unavailable.');
}

export function registerCustomObjectTools(server: McpServer, principal: McpPrincipal, origin: string) {
  if (!customObjectsEnabled()) return;
  const read = { readOnlyHint: true, idempotentHint: true, destructiveHint: false, openWorldHint: false };
  server.registerTool('propose_custom_object', {
    description: 'Preview a bounded box-and-cylinder object without saving. Supply replaces_asset_id to propose a new version. Show the approval URL to the owner and wait for approval.',
    inputSchema: { project_id: projectIdSchema, replaces_asset_id: assetIdSchema.optional(), ...customSpecFields }, annotations: { ...read, idempotentHint: false },
  }, async ({ project_id, replaces_asset_id, ...spec }) => {
    try {
      authorize(principal, 'projects:write', project_id);
      await ownedProject(principal.userId, project_id);
      await requireCustomGlbPlan(principal.userId);
      const replaces_id = replaces_asset_id?.slice(7);
      if (replaces_id) await assetVersion(project_id, replaces_id);
      const { triangleCount } = compileCustomSpec(spec);
      const { proposal_id, proposal } = signCustomProposal({ project_id, user_id: principal.userId, token_id: principal.tokenId, spec, replaces_id });
      const approvalUrl = new URL('/mcp/custom-object', origin);
      approvalUrl.hash = new URLSearchParams({ proposal: proposal_id }).toString();
      return toolResult({ proposal_id, status: 'awaiting_confirmation', approval_url: approvalUrl.href,
        ...(replaces_asset_id && { replaces_asset_id }),
        expires_at: new Date(proposal.expires_at * 1000).toISOString(), summary: spec.intent, name: spec.name,
        bounding_box: { min: [-spec.dimensions.w / 2, 0, -spec.dimensions.d / 2],
          max: [spec.dimensions.w / 2, spec.dimensions.h, spec.dimensions.d / 2], units: 'm' }, parts: spec.parts,
        materials: [...new Set(spec.parts.map(part => part.color ?? part.finish ?? 'wood'))], triangle_estimate: triangleCount,
        preview: { mime_type: 'image/svg+xml', svg: customObjectPreview(spec) }, placement_suggestion: 'Place on a level surface and inspect clearances.' });
    } catch (error) { return toolFailure(error); }
  });
  const saveApproved = (updating: boolean) => async ({ proposal_id }: { proposal_id: string }) => {
    try {
      const proposal = readCustomProposal(proposal_id);
      checkProposalPrincipal(proposal, principal);
      if (Boolean(proposal.replaces_id) !== updating)
        throw new McpToolError('invalid_proposal', updating ? 'Use a proposal made with replaces_asset_id.' : 'Use update_custom_object for a version proposal.');
      await requireCustomGlbPlan(principal.userId);
      const { binary, triangleCount } = compileCustomSpec(proposal.spec);
      const { data, error } = await adminClient().rpc('mcp_create_custom_object', {
        p_id: proposal.id, p_project_id: proposal.project_id, p_user_id: principal.userId, p_token_id: principal.tokenId,
        p_proposal_hash: hashToken(proposal_id), p_spec: proposal.spec, p_glb: `\\x${binary.toString('hex')}`, p_triangle_count: triangleCount,
        p_replaces_id: proposal.replaces_id ?? null,
      });
      if (error || !data) customWriteError(error);
      return toolResult({ ...data, ...placement(proposal.spec, data.asset_id), project_id: proposal.project_id, triangle_count: triangleCount });
    } catch (error) { return toolFailure(error); }
  };
  server.registerTool('create_custom_object', {
    description: 'Compile and save the exact object approved by the project owner. Reuse the same proposal ID for retries.',
    inputSchema: { proposal_id: proposalIdSchema }, annotations: { ...read, readOnlyHint: false },
  }, saveApproved(false));
  server.registerTool('update_custom_object', {
    description: 'Save an approved new version with a new catalog ID. Existing placements keep the version they were created with. First propose using replaces_asset_id and ask the owner for approval.',
    inputSchema: { proposal_id: proposalIdSchema }, annotations: { ...read, readOnlyHint: false },
  }, saveApproved(true));
  server.registerTool('delete_custom_object', {
    description: 'Archive a custom object by its latest asset ID so it cannot be placed again. Existing placements keep their saved shape.',
    inputSchema: { project_id: projectIdSchema, asset_id: assetIdSchema }, annotations: { ...read, readOnlyHint: false, destructiveHint: true },
  }, async ({ project_id, asset_id }) => {
    try {
      authorize(principal, 'projects:write', project_id);
      const { data, error } = await adminClient().rpc('mcp_archive_custom_object', {
        p_id: asset_id.slice(7), p_project_id: project_id, p_user_id: principal.userId, p_token_id: principal.tokenId,
      });
      if (error || !data) customWriteError(error);
      return toolResult(data);
    } catch (error) { return toolFailure(error); }
  });
  server.registerTool('get_custom_object', {
    description: 'Read one saved custom object and its validated editor placement fields. Include GLB bytes only when downloading the asset.',
    inputSchema: { project_id: projectIdSchema, asset_id: assetIdSchema, include_glb: z.boolean().default(false) }, annotations: read,
  }, async ({ project_id, asset_id, include_glb }) => {
    try {
      authorize(principal, 'projects:read', project_id);
      await ownedProject(principal.userId, project_id);
      const data = await assetVersion(project_id, asset_id.slice(7));
      const { spec } = data;
      return toolResult({ ...placement(spec, asset_id), version: data.version, triangle_count: data.triangle_count,
        ...(include_glb && { mime_type: 'model/gltf-binary', encoding: 'base64', glb: compileCustomSpec(spec).binary.toString('base64') }) });
    } catch (error) { return toolFailure(error); }
  });
}
