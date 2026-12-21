import 'server-only';
import { adminClient, authorize, type McpPrincipal } from '@/mcp/auth';
import type { DesignDocument } from '@/mcp/document';
import { payloadHash } from '@/mcp/payload-hash';
import type { ObservedSummary } from './continuity-validation';
import type { RunPhase } from './types';
import { createCheckpointBatchHook } from './checkpoints.server';
import { phaseActivitySummary } from './activity-summary';
import { publicSummary } from './continuity-validation';
export const liveAgentEnabled = () => process.env.LIVE_AGENT_SYNC === 'true';
// Cold connections and cross-region requests can exceed 600 ms even when storage is healthy.
// Keep every optional request bounded without dropping normal preview/save activity.
const activityStorageTimeoutMs = 5000;
// Never log database messages, credentials, tool arguments, or project contents.
function activityFailure(stage: string, error?: unknown) {
 const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
 const description = error && typeof error === 'object'
  ? ['name','message'].map(key => key in error ? String((error as Record<string,unknown>)[key]) : '').join(' ') : '';
 const failureCode = /\b(?:TimeoutError|AbortError)\b/.test(description) ? 'timeout'
  : /^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(code) ? code : error ? 'unavailable' : 'not_found';
 console.warn(JSON.stringify({event:'live_agent_delivery_failed',stage,
  code:failureCode}));
}
export type CompletedBatch = { runId: string; ownerId: string; projectId?: string; baseRevision?: string | null;
 document: DesignDocument; affectedEntityIds?: string[]; batchIndex: number; final?: boolean };
export type CompletedBatchHook = (batch: CompletedBatch) => Promise<void>;
const batchHooks = new Set<CompletedBatchHook>();
async function optionalHook(task: () => Promise<void>) {
 let timer:ReturnType<typeof setTimeout> | undefined;
 try { await Promise.race([task(),new Promise<void>(resolve=>{timer=setTimeout(resolve,2000);})]); }
 catch { /* Optional hook failures do not change build outcome. */ }
 finally { clearTimeout(timer); }
}
export function registerCompletedBatchHook(hook: CompletedBatchHook) { batchHooks.add(hook); return () => batchHooks.delete(hook); }
registerCompletedBatchHook(createCheckpointBatchHook());
export type RunDetail = { key?: string; checkpointVersion?: number; revision?: string; projectId?: string; summary?: ObservedSummary; decision?: string };
export type BuildRunContext = { id: string; emit: (phase: RunPhase, detail?: RunDetail) => Promise<void>;
 bindSave: (hash: string) => Promise<void>; completedBatch: (batch: Pick<CompletedBatch,'document'|'batchIndex'|'final'|'affectedEntityIds'>) => Promise<void> };
// Each optional dependency is isolated, including admin-client construction. No user payloads in logs/events.
export async function beginBuildRun(principal: McpPrincipal, input: { requestId: string; projectId?: string;
 resumePlanning?: boolean; baseRevision?: string | null; identityHash: string }, extensions: {completedBatch?: CompletedBatchHook} = {}): Promise<BuildRunContext | undefined> {
 if (!liveAgentEnabled()) return;
 try {
  authorize(principal,'projects:read',input.projectId);
  if (!input.projectId && principal.projectIds) return;
  const db = adminClient();
  if (input.projectId) {
   const { data, error } = await db.from('projects').select('id').eq('id',input.projectId).eq('user_id',principal.userId).abortSignal(AbortSignal.timeout(activityStorageTimeoutMs)).maybeSingle();
   if (!data) { activityFailure('project_lookup',error); return; }
  }
  const request_key = payloadHash({ token:principal.tokenId, request:input.requestId, identity:input.identityHash });
  // A planning run has no draft yet. Claim it once for this exact preview.
  // Subsequent retries still use the full payload-bound request key.
  if (input.resumePlanning) {
   const planningKey = payloadHash({token:principal.tokenId,request:input.requestId,identity:'planning'});
   const claim = db.from('agent_runs').update({request_key,base_revision:input.baseRevision ?? null})
     .eq('owner_id',principal.userId).eq('token_id',principal.tokenId).eq('request_id',input.requestId)
     .eq('request_key',planningKey).eq('phase','preparing').gt('expires_at',new Date().toISOString());
   const {error} = await (input.projectId ? claim.eq('project_id',input.projectId) : claim.is('project_id',null))
     .abortSignal(AbortSignal.timeout(activityStorageTimeoutMs));
   if (error) activityFailure('planning_link',error);
  }
  const { error: insertError } = await db.from('agent_runs').upsert({ owner_id:principal.userId,token_id:principal.tokenId,
   request_id:input.requestId,request_key,project_id:input.projectId ?? null,base_revision:input.baseRevision ?? null },
   { onConflict:'owner_id,request_key',ignoreDuplicates:true }).abortSignal(AbortSignal.timeout(activityStorageTimeoutMs));
  if (insertError) { activityFailure('run_insert',insertError); return; }
  const { data, error: lookupError } = await db.from('agent_runs').select('id').eq('owner_id',principal.userId).eq('request_key',request_key).abortSignal(AbortSignal.timeout(activityStorageTimeoutMs)).single();
  if (!data) { activityFailure('run_lookup',lookupError); return; }
  const id = data.id as string;
  const startedAt = Date.now();
  const context: BuildRunContext = { id,
   async emit(phase, detail={}) { try { const summariesEnabled = process.env.LIVE_AGENT_CONTINUITY === 'true'; const {error} = await db.rpc(summariesEnabled ? 'agent_run_event_with_summary' : 'agent_run_event',{p_run:id,p_owner:principal.userId,p_phase:phase,
    p_key:detail.key ?? phase,p_checkpoint:detail.checkpointVersion ?? null,p_revision:detail.revision ?? null,p_project:detail.projectId ?? null,...(summariesEnabled && {p_summary:phaseActivitySummary(phase,Date.now()-startedAt,detail.summary),p_decision:detail.decision ? publicSummary(detail.decision) : null})}).abortSignal(AbortSignal.timeout(activityStorageTimeoutMs)); if(error)activityFailure('event_write',error); } catch(error) { activityFailure('event_write',error); } },
   async bindSave(hash) { try { const {error} = await db.from('agent_runs').update({save_hash:hash}).eq('id',id).eq('owner_id',principal.userId).abortSignal(AbortSignal.timeout(activityStorageTimeoutMs)); if(error)activityFailure('save_binding',error); } catch(error) { activityFailure('save_binding',error); } },
   async completedBatch(batch) { for (const hook of [...batchHooks,...(extensions.completedBatch ? [extensions.completedBatch] : [])]) { try { await optionalHook(()=>hook({ ...batch,runId:id,ownerId:principal.userId,
    projectId:input.projectId,baseRevision:input.baseRevision,document:structuredClone(batch.document) })); } catch { /* Checkpoints never change build outcome. */ } } },
  };
  await context.emit('preparing');
  return context;
 } catch(error) { activityFailure('run_start',error); return; }
}

// Planning calls are stateless. Never guess a session from the latest user activity.
export async function observePlanningTool(principal:McpPrincipal, runId:string|undefined,
 tool:'get_build_schema'|'search_catalog'|'search_catalog_batch'|'get_design_guidance') {
 if (!runId || !liveAgentEnabled() || process.env.LIVE_AGENT_CONTINUITY!=='true') return;
 try {
  const db = adminClient();
  const signal = AbortSignal.timeout(1500);
  const {data} = await db.from('agent_runs').select('request_key,request_id,project_id')
    .eq('id',runId).eq('owner_id',principal.userId).eq('token_id',principal.tokenId)
    .eq('phase','preparing').abortSignal(signal).maybeSingle();
  if (!data || data.request_key!==payloadHash({token:principal.tokenId,request:data.request_id,identity:'planning'})) return;
  if (principal.projectIds && !data.project_id) return;
  authorize(principal,'projects:read',data.project_id ?? undefined);
  const {error} = await db.rpc('agent_run_event_with_summary',{
    p_run:runId,p_owner:principal.userId,p_phase:'preparing',p_key:'planning:'+tool+':'+crypto.randomUUID(),
    p_checkpoint:null,p_revision:null,p_project:null,p_decision:null,
    p_summary:{effects:['MCP · '+tool.replaceAll('_',' ')]},
  }).abortSignal(signal);
  if (error) activityFailure('planning_tool',error);
 } catch(error) { activityFailure('planning_tool',error); }
}
