import 'server-only';
import { adminClient, type McpPrincipal } from './auth';
import { mcpClientFamily, mcpRecord, mcpRequestId, mcpResultMetadata, mcpUuid } from './observability';

const mutations = new Set(['apply_changes', 'create_project', 'restore_revision', 'undo_last_agent_change',
  'create_custom_object', 'update_custom_object', 'delete_custom_object', 'duplicate_project', 'rename_project',
  'archive_project', 'export_project', 'start_job', 'save_workspace_build']);
const conditionalMutations = new Set(['set_lighting_mood', 'create_room_from_archetype', 'furnish_room', 'apply_style', 'add_outdoor_terrace']);

export function mutationAuditEnabled() {
  return process.env.MCP_MUTATION_AUDIT === 'true' ||
    (process.env.MCP_MUTATION_AUDIT !== 'false' && process.env.NODE_ENV === 'development');
}

export function mutationAuditEvent({ principal, request, body, status, latencyMs }: {
  principal: McpPrincipal;
  request: Request; body: unknown; status: number; latencyMs: number;
}) {
  const { method, params } = mcpRecord(body);
  if (method !== 'tools/call') return null;
  const { name, arguments: input } = mcpRecord(params);
  const args = mcpRecord(input);
  if (typeof name !== 'string' || (!mutations.has(name) && !(conditionalMutations.has(name) && args.dry_run === false))) return null;
  const { failed, result } = mcpResultMetadata();
  return {
    p_request_id: mcpRequestId(), p_actor_id: principal.userId,
    p_client: mcpClientFamily(request) ?? principal.credentialKind ?? 'unknown', p_tool: name,
    p_project_id: result?.projectId ?? mcpUuid(args.project_id), p_revision: result?.revision ?? null,
    p_operation_request_id: mcpUuid(args.request_id),
    p_outcome: status >= 400 || failed || !result ? 'rejected' : 'succeeded',
    p_latency_ms: Math.round(latencyMs),
  };
}

export async function recordMcpMutation(input: Parameters<typeof mutationAuditEvent>[0]) {
  if (!mutationAuditEnabled()) return;
  const event = mutationAuditEvent(input);
  if (!event) return;
  try {
    const { error } = await adminClient().rpc('mcp_record_mutation', event).abortSignal(AbortSignal.timeout(1500));
    if (!error) return;
  } catch { /* The response preserves the actual result of the preceding tool call. */ }
  console.warn(JSON.stringify({ event: 'mcp_mutation_audit_unavailable', request_id: event.p_request_id }));
}
