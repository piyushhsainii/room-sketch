import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { adminClient, authorize, type McpPrincipal } from './auth';
import { McpToolError } from './errors';
import { toolFailure, toolResult, toolOutputSchema } from './tool-response';
import { liveAgentEnabled } from '@/lib/live-agent/server';
import { observedSummarySchema, publicSummary, sanitizeObservedSummary } from '@/lib/live-agent/continuity-validation';
import { summarizeArchitectSession } from '@/lib/live-agent/architect-activity';
import type { AgentRun, RunEvent } from '@/lib/live-agent/types';

export async function readBuildActivity(principal: McpPrincipal, runId: string, after = 0, limit = 50) {
 authorize(principal,'projects:read');
 if (!liveAgentEnabled()) throw new McpToolError('unavailable','Build activity is not enabled.');
 const db=adminClient();
 const {data,error}=await db.from('agent_runs').select('id,project_id,base_revision,phase,sequence,checkpoint_version,committed_revision,created_at,updated_at,expires_at')
  .eq('id',runId).eq('owner_id',principal.userId).abortSignal(AbortSignal.timeout(5000)).maybeSingle();
 if(error) throw new McpToolError('unavailable','Build activity is temporarily unavailable.');
 if(!data || (!data.project_id && principal.projectIds)) throw new McpToolError('not_found','Build session not found or not authorized.');
 const stored=data as AgentRun;
 const run=stored.phase!=='saved'&&Date.parse(stored.expires_at)<=Date.now()?{...stored,phase:'inactive' as const}:stored;
 authorize(principal,'projects:read',run.project_id??undefined);
 const summaries=process.env.LIVE_AGENT_CONTINUITY==='true';
 const {data:rows,error:eventError}=await db.from('agent_run_events').select('run_id,sequence,phase,checkpoint_version,committed_revision,created_at'+(summaries?',observed_summary,decision_summary':''))
  .eq('run_id',runId).gt('sequence',after).order('sequence').limit(limit+1).abortSignal(AbortSignal.timeout(5000));
 if(eventError) throw new McpToolError('unavailable','Build events are temporarily unavailable.');
 const events:RunEvent[]=(rows??[]).slice(0,limit).map(row=>{
  const event=row as unknown as RunEvent;
  const parsed=observedSummarySchema.safeParse(event.observed_summary??{});
  return {run_id:runId,sequence:event.sequence,phase:event.phase,created_at:event.created_at,
   ...(event.committed_revision&&{committed_revision:event.committed_revision}),
   observed_summary:parsed.success?sanitizeObservedSummary(parsed.data):null,
   ...(typeof event.decision_summary==='string'&&{decision_summary:publicSummary(event.decision_summary)})};
 });
 return {run,events,page_summary:summarizeArchitectSession(events,runId),has_more:(rows?.length??0)>limit,
  next_sequence:events.at(-1)?.sequence??after,details_enabled:summaries};
}

export function registerBuildActivityTools(server:McpServer,principal:McpPrincipal) {
 server.registerTool('get_build_activity',{
  description:'Read confirmed operations, batch progress, review results, public agent summaries and save outcomes for an owned build session. Use run_id returned by preview/save tools. Page with after_sequence; these are persisted results, not private reasoning or raw server logs.',
  inputSchema:{run_id:z.string().uuid(),after_sequence:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),limit:z.number().int().min(1).max(100).default(50)},
  outputSchema:toolOutputSchema,annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
 },async ({run_id,after_sequence,limit})=>{
  try{return toolResult(await readBuildActivity(principal,run_id,after_sequence,limit));}
  catch(error){return toolFailure(error instanceof McpToolError?error:new McpToolError('unavailable','Build activity is temporarily unavailable.'));}
 });
}
