import { randomUUID } from 'node:crypto';
import { getEntitlements, PlanLimitError, requireProjectSlot } from '@/lib/entitlements';
import { projectFloorPlanToSceneJSON } from '@/lib/workspace/floorPlanConvertor';
import { sceneConfigToWorkspaceConfig } from '@/lib/workspace/sceneConfigToWorkspaceConfig';
import { migrateToMultiFloor } from '@/components/workspace/lib/migrateToMultiFloor';
import { adminClient, authorize, type McpPrincipal } from './auth';
import { emptyDocument, type DesignDocument } from './document';
import { McpToolError } from './errors';
import { parseDocument } from './document-schema';
import type { inspectRequirements } from './design-requirements';
import type { reviewWorkspace } from './workspace-review';
import type { stageWorkspaceBuild } from './workspace-build';
import type { ProjectRevision, RevisionSource } from '@/lib/workspace/revision-types';
import { combineRevisionSummaries, historyEnabled, revisionKey } from './revisions';
import { payloadHash } from './payload-hash';
export { payloadHash } from './payload-hash';

export type WriteResult = { proposal_hash?: string; project_id: string; revision: string; refs?: Record<string, string>; changes?: string[]; diagnostics?: unknown[];
  requirements?: ReturnType<typeof inspectRequirements>; workspace_review?: ReturnType<typeof reviewWorkspace>; auto_repairs?: string[];
  routes?: ReturnType<typeof stageWorkspaceBuild>['routes'];
  readiness?: Record<string, unknown>; reference_review?: unknown;
  rebased?: boolean; from_revision?: string | null; to_revision?: string | null };

export class ProjectService {
  private db = adminClient();
  constructor(readonly principal: McpPrincipal) {}

  async plan() { return getEntitlements(this.db, this.principal.userId); }

  async list(offset: number, limit: number) {
    authorize(this.principal, 'projects:read');
    let query = this.db.from('projects').select('id,name,updated_at').eq('user_id', this.principal.userId)
      .or('archived.is.null,archived.eq.false');
    if (this.principal.projectIds) query = query.in('id', this.principal.projectIds);
    const { data, error } = await query.order('updated_at', { ascending: false }).order('id').range(offset, offset + limit);
    if (error) throw new Error(error.message);
    return { projects: (data ?? []).slice(0, limit), next_offset: (data?.length ?? 0) > limit ? offset + limit : null };
  }

  async get(projectId: string) {
    authorize(this.principal, 'projects:read', projectId);
    const { data, error } = await this.db.from('projects').select('id,name,updated_at,floorplan_editor_state')
      .eq('user_id', this.principal.userId).eq('id', projectId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new McpToolError('not_found', 'Project not found or not authorized.');
    const state = data.floorplan_editor_state;
    if (!state?.sceneConfig || (!state.projectFloorPlan && !state.floorPlanState))
      throw new McpToolError('unsupported_document', 'Open and save this project in the RoomSketch editor before using MCP.');
    const document = parseDocument({ revision: state.revision ?? null,
      projectFloorPlan: migrateToMultiFloor(state.projectFloorPlan ?? state.floorPlanState), sceneConfig: state.sceneConfig });
    const latest = historyEnabled() ? await this.revision(projectId, document.revision) : null;
    return { id: data.id as string, name: data.name as string, document, updated_at: data.updated_at as string,
      last_modified_by: (latest?.source ?? null) as RevisionSource | null };
  }

  async history(projectId: string, limit: number, cursor?: number) {
    authorize(this.principal, 'projects:read', projectId);
    const { data, error } = await this.db.from('project_revisions')
      .select('revision,parent_revision,source,client,request_id,summary,created_at,sequence,projects!inner(user_id)')
      .eq('projects.user_id', this.principal.userId).eq('project_id', projectId).order('sequence', { ascending: false })
      .lt('sequence', cursor ?? Number.MAX_SAFE_INTEGER).limit(limit + 1);
    if (error) throw new Error(error.message);
    const rows = data.slice(0, limit);
    return {
      revisions: rows.map(({ sequence, projects: _owner, ...row }) => ({ ...row, revision: row.revision || null,
        parent_revision: row.parent_revision || null, order: sequence }) as ProjectRevision & { order: number }),
      next: data.length > limit ? rows.at(-1)?.sequence : undefined,
    };
  }

  async revision(projectId: string, revision: string | null, includeSnapshot = false) {
    authorize(this.principal, 'projects:read', projectId);
    // The project lookup keeps access tied to current ownership even if ownership changes.
    const { data, error } = await this.db.from('project_revisions')
      .select(includeSnapshot
        ? 'revision,parent_revision,source,client,request_id,summary,created_at,snapshot,sequence,projects!inner(user_id)'
        : 'revision,parent_revision,source,client,request_id,summary,created_at,sequence,projects!inner(user_id)')
      .eq('projects.user_id', this.principal.userId).eq('project_id', projectId).eq('revision', revisionKey(revision)).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const { projects: _owner, snapshot, sequence, ...row } = data as unknown as ProjectRevision & {
      projects: unknown; snapshot?: DesignDocument; sequence: number;
    };
    return { ...row, revision: row.revision || null, parent_revision: row.parent_revision || null,
      has_parent: row.parent_revision !== null, order: sequence, snapshot };
  }

  async changesSince(projectId: string, base: string | null, current: string | null) {
    if (base === current) return combineRevisionSummaries([]);
    if (!historyEnabled()) return combineRevisionSummaries([], true);
    const batch = await this.history(projectId, 101);
    const currentIndex = batch.revisions.findIndex(item => item.revision === current);
    const baseIndex = batch.revisions.findIndex(item => item.revision === base);
    if (currentIndex < 0 || baseIndex <= currentIndex)
      return combineRevisionSummaries([], true);
    return combineRevisionSummaries(batch.revisions.slice(currentIndex, baseIndex).map(item => item.summary));
  }

  async restore(projectId: string, requestId: string, baseRevision: string | null, target?: { revision: string | null }) {
    authorize(this.principal, 'projects:write', projectId);
    const hash = payloadHash({ tool: target ? 'restore_revision' : 'undo_last_agent_change', projectId, baseRevision, target });
    const receipt = await this.receipt(requestId, hash);
    if (receipt) return { ...receipt, replayed: true };
    const project = await this.get(projectId);
    if (project.document.revision !== baseRevision) throw new McpToolError('revision_conflict', 'Read the latest revision before restoring.');
    const latest = target ? null : await this.revision(projectId, baseRevision);
    if (!target && (latest?.source !== 'mcp' || !latest.has_parent))
      throw new McpToolError('undo_unsafe', 'Undo needs a most recent agent edit with a saved parent. Later editor edits may depend on the agent change.');
    const restored = await this.revision(projectId, target ? target.revision : latest!.parent_revision, true);
    if (!restored?.snapshot) throw new McpToolError('not_found', 'That revision is outside the available project history.');
    const raw = restored.snapshot as DesignDocument & { floorPlanState?: Parameters<typeof migrateToMultiFloor>[0] };
    const document = parseDocument({ ...raw, revision: raw.revision ?? null,
      projectFloorPlan: migrateToMultiFloor(raw.projectFloorPlan ?? raw.floorPlanState!) });
    return this.write({ projectId, requestId, hash, baseRevision, document });
  }

  async receipt(requestId: string, hash: string): Promise<WriteResult | null> {
    authorize(this.principal, 'projects:write');
    const { data, error } = await this.db.from('mcp_operations').select('payload_hash,result')
      .eq('token_id', this.principal.tokenId).eq('request_id', requestId)
      .gt('created_at', new Date(Date.now() - 86_400_000).toISOString()).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    if (data.payload_hash !== hash) throw new McpToolError('idempotency_mismatch', 'request_id was already used with different arguments.');
    return data.result as WriteResult;
  }

  async write(args: { requestId: string; hash: string; projectId: string; name?: string;
    baseRevision: string | null; document: DesignDocument; result?: Partial<WriteResult>; create?: boolean }) {
    authorize(this.principal, 'projects:write', args.create ? undefined : args.projectId);
    if (args.create && this.principal.projectIds) throw new McpToolError('insufficient_scope', 'Project-restricted tokens cannot create projects.');
    const plan = await this.plan();
    const revision = randomUUID();
    const document = { ...args.document, revision };
    const result = { ...args.result, project_id: args.projectId, revision,
      ...(args.create ? { floor_id: document.projectFloorPlan.floors[0].id } : {}) };
    const { data, error } = await this.db.rpc('mcp_write_project', {
      p_token_id: this.principal.tokenId, p_request_id: args.requestId, p_hash: args.hash,
      p_project_id: args.projectId, p_create: args.create ?? false, p_name: args.name ?? '',
      p_base_revision: args.baseRevision, p_document: document,
      p_scene: projectFloorPlanToSceneJSON(document.projectFloorPlan, document.sceneConfig),
      p_config: sceneConfigToWorkspaceConfig(document.sceneConfig), p_result: result,
      // SQL treats NULL as unlimited. Keep authentication, ownership and revision checks in the RPC.
      p_project_limit: Number.isFinite(plan.projectLimit) ? plan.projectLimit : null,
    });
    if (error) {
      const codes = ['revision_conflict', 'not_found', 'insufficient_scope', 'idempotency_conflict', 'unauthorized', 'project_limit'];
      const code = codes.find(code => error.message.includes(code));
      if (code) throw new McpToolError(code === 'idempotency_conflict' ? 'idempotency_mismatch' : code, code === 'revision_conflict'
        ? 'Project changed. Read the current revision and replan your edits.' : code.replaceAll('_', ' '));
      throw new Error(error.message);
    }
    return data as WriteResult;
  }

  async create(name: string, requestId: string, source?: {
    identity: Record<string, unknown>; prepare: (document: DesignDocument) => Promise<DesignDocument>;
  }) {
    authorize(this.principal, 'projects:write');
    if (this.principal.projectIds) throw new McpToolError('insufficient_scope', 'Project-restricted tokens cannot create projects.');
    const hash = payloadHash({ tool: 'create_project', name, ...source?.identity });
    const receipt = await this.receipt(requestId, hash);
    if (receipt) return receipt;
    const document = emptyDocument();
    document.projectFloorPlan.activeFloorId = document.projectFloorPlan.floors[0].id;
    const result = await this.write({ requestId, hash, projectId: randomUUID(), name, baseRevision: null,
      document: source ? await source.prepare(document) : document, create: true });
    return result;
  }

  async updateMetadata(projectId: string, patch: { name?: string; archived?: boolean }) {
    authorize(this.principal, 'projects:write', projectId);
    const query = () => this.db.from('projects');
    const current = await query().select('id,name,archived,updated_at').eq('id', projectId).eq('user_id', this.principal.userId).maybeSingle();
    if (current.error) throw new Error(current.error.message);
    if (!current.data) throw new McpToolError('not_found', 'Project not found or not authorized.');
    if (patch.archived === false && current.data.archived === true) {
      await requireProjectSlot(this.db, this.principal.userId);
    }
    const target = { ...(patch.name !== undefined && { name: patch.name }),
      ...(patch.archived !== undefined && { archived: patch.archived, archived_at: patch.archived ? new Date().toISOString() : null }) };
    if ((patch.name === undefined || patch.name === current.data.name) &&
        (patch.archived === undefined || patch.archived === current.data.archived)) {
      return { project_id: projectId, name: current.data.name, archived: current.data.archived, updated_at: current.data.updated_at };
    }
    const { data, error } = await query().update(target).eq('updated_at', current.data.updated_at).eq('id', projectId).eq('user_id', this.principal.userId)
      .select('name,archived,updated_at').maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new McpToolError('revision_conflict', 'Project metadata changed. Read the project before retrying.');
    return { project_id: projectId, ...data };
  }
}

export function planError(error: unknown) {
  if (error instanceof PlanLimitError) return new McpToolError('plan_limit', error.message);
  return error;
}
