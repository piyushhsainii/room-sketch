import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

const requests = new AsyncLocalStorage<{
  requestId: string; failed: boolean; result?: { projectId: string | null; revision: string | null };
  diagnostics?: Record<string, unknown>; classification?: 'blocked' | 'unverified';
}>();
const methods = new Set(['initialize', 'notifications/initialized', 'ping', 'tools/list', 'tools/call',
  'resources/list', 'resources/read', 'resources/templates/list', 'prompts/list', 'prompts/get']);
const tools = new Set([
  'add_outdoor_terrace', 'apply_changes', 'apply_style', 'check_layout', 'create_custom_object', 'create_project',
  'create_room_from_archetype', 'delete_custom_object', 'duplicate_project', 'export_project', 'furnish_room',
  'generate_furniture_glb', 'get_archetype', 'get_build_activity', 'get_capabilities', 'get_catalog_item', 'get_changes_since',
  'get_design_guidance', 'get_job', 'get_preview', 'get_project', 'get_revision', 'get_room_summary', 'get_scene',
  'list_archetypes', 'list_materials', 'list_projects', 'list_revisions', 'preview_changes', 'propose_custom_object',
  'rename_project', 'archive_project', 'render_preview', 'restore_revision', 'search_catalog', 'set_lighting_mood',
  'check_routes', 'compare_designs', 'start_job', 'undo_last_agent_change', 'update_custom_object', 'validate_project',
  'get_build_schema', 'plan_workspace_design', 'preview_workspace_build', 'save_workspace_build', 'review_workspace', 'preview_workspace_repairs',
  'inspect_workspace_draft', 'review_reference_plan', 'render_editor_review',
]);

export function mcpObservabilityEnabled() {
  return process.env.MCP_OBSERVABILITY === 'true' ||
    (process.env.MCP_OBSERVABILITY !== 'false' && process.env.NODE_ENV === 'development');
}

export function withMcpRequest<T>(handle: () => T) {
  return requests.run({ requestId: randomUUID(), failed: false }, handle);
}

export function mcpRequestId() { return requests.getStore()?.requestId ?? randomUUID(); }

export function noteMcpOutcome(errorCode?: string) {
  const context = requests.getStore();
  if (context && errorCode) context.failed = true;
  if (context && errorCode && /^(invalid_input|invalid_geometry|unsupported_material|workspace_not_ready|native_review_required|reference_manifest_changed|layout_blocked|revision_conflict|preview_mismatch|not_found|stale_draft|response_limit)$/.test(errorCode))
    context.diagnostics = { ...context.diagnostics, error_code: errorCode };
}

export function mcpRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function mcpUuid(value: unknown) {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) ? value : null;
}

export function noteMcpResult(value: unknown) {
  const context = requests.getStore();
  if (!context) return;
  const data = mcpRecord(value);
  if (data.error) context.failed = true;
  else context.result = { projectId: mcpUuid(data.project_id), revision: mcpUuid(data.revision) };
  const review = mcpRecord(data.workspace_review), reference = mcpRecord(data.reference_review), visual = mcpRecord(data.visual_preview);
  const diagnostics: Record<string, unknown> = { ...context.diagnostics };
  if (typeof review.blocking === 'number') diagnostics.blocking_findings = review.blocking;
  if (typeof review.truncated === 'boolean') diagnostics.findings_truncated = review.truncated;
  if (typeof data.proposal_hash === 'string' && /^[a-f0-9]{64}$/.test(data.proposal_hash)) diagnostics.proposal_hash = data.proposal_hash;
  if (['schematic', 'editor_webgl', 'unavailable'].includes(String(visual.kind))) diagnostics.render_kind = visual.kind;
  if (data.ready === false) context.classification = 'blocked';
  else if (reference.status === 'unverified') context.classification = 'unverified';
  if (Array.isArray(data.routes)) diagnostics.failed_routes = data.routes.filter(r => mcpRecord(r).connected === false).length;
  if (Object.keys(diagnostics).length) context.diagnostics = diagnostics;
}

export function mcpResultMetadata() {
  const context = requests.getStore();
  return { failed: context?.failed ?? false, result: context?.result };
}

export function noteMcpRpcResult(value: unknown) {
  const rpc = mcpRecord(value), result = mcpRecord(rpc.result), error = mcpRecord(rpc.error);
  if (result.isError === true || typeof error.code === 'number') noteMcpOutcome(error.code === -32602 || result.isError === true ? 'invalid_input' : 'invalid_request');
}

export function mcpClientFamily(request: Request, clientInfo?: unknown) {
  for (const value of [clientInfo, request.headers.get('user-agent')]) {
    if (typeof value !== 'string') continue;
    const match = /\b(codex|claude|chatgpt|inspector)\b/i.exec(value);
    if (match) return match[1].toLowerCase();
  }
  return null;
}

export function logMcpRequest({ request, body, status, latencyMs }: {
  request: Request; body: unknown; status: number; latencyMs: number;
}) {
  if (!mcpObservabilityEnabled()) return;
  const { method, params } = mcpRecord(body);
  const rpcMethod = typeof method === 'string' && methods.has(method) ? method : null;
  const tool = rpcMethod === 'tools/call' ? mcpRecord(params).name : null;
  const clientInfo = rpcMethod === 'initialize' ? mcpRecord(mcpRecord(params).clientInfo).name : undefined;
  const client = mcpClientFamily(request, clientInfo);
  console.info(JSON.stringify({ event: 'mcp_request', request_id: mcpRequestId(),
    method: request.method === 'POST' || request.method === 'GET' ? request.method : 'OTHER', rpc_method: rpcMethod,
    tool: typeof tool === 'string' && tools.has(tool) ? tool : null, client,
    status, outcome: status >= 400 || requests.getStore()?.failed ? 'error' : requests.getStore()?.classification ?? 'ok', latency_ms: Math.round(latencyMs),
    ...(requests.getStore()?.diagnostics && { diagnostics: requests.getStore()!.diagnostics }),
  }));
}
