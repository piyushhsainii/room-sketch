import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

const requests = new AsyncLocalStorage<{
  requestId: string; failed: boolean; result?: { projectId: string | null; revision: string | null };
}>();
const methods = new Set(['initialize', 'notifications/initialized', 'ping', 'tools/list', 'tools/call',
  'resources/list', 'resources/read', 'resources/templates/list', 'prompts/list', 'prompts/get']);
const tools = new Set([
  'add_outdoor_terrace', 'apply_changes', 'apply_style', 'check_layout', 'create_custom_object', 'create_project',
  'create_room_from_archetype', 'delete_custom_object', 'duplicate_project', 'export_project', 'furnish_room',
  'generate_furniture_glb', 'get_archetype', 'get_capabilities', 'get_catalog_item', 'get_changes_since',
  'get_design_guidance', 'get_job', 'get_preview', 'get_project', 'get_revision', 'get_room_summary', 'get_scene',
  'list_archetypes', 'list_materials', 'list_projects', 'list_revisions', 'preview_changes', 'propose_custom_object',
  'rename_project', 'archive_project', 'render_preview', 'restore_revision', 'search_catalog', 'set_lighting_mood',
  'check_routes', 'compare_designs', 'start_job', 'undo_last_agent_change', 'update_custom_object', 'validate_project',
  'get_build_schema', 'preview_workspace_build', 'save_workspace_build',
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
}

export function mcpResultMetadata() {
  const context = requests.getStore();
  return { failed: context?.failed ?? false, result: context?.result };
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
    status, outcome: status >= 400 || requests.getStore()?.failed ? 'error' : 'ok', latency_ms: Math.round(latencyMs),
  }));
}
