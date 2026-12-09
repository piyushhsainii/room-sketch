import {observedSummarySchema,sanitizeObservedSummary} from './continuity-validation';
import {phaseLabel,type AgentRun,type RunEvent} from './types';
import {presentTimeline,type TimelineEntry} from './timeline-presentation';

export function mergeRunEvents(current:RunEvent[],incoming:RunEvent[],runId:string){
 const ordered=new Map<number,RunEvent>();
 for(const event of [...current,...incoming])if(event.run_id===runId&&Number.isSafeInteger(event.sequence)&&event.sequence>0&&!ordered.has(event.sequence))ordered.set(event.sequence,event);
 return [...ordered.values()].sort((a,b)=>a.sequence-b.sequence).slice(-500);
}

export function activityEntries(events:RunEvent[]):TimelineEntry[]{
 return events.flatMap(event=>{
  const parsed=observedSummarySchema.safeParse(event.observed_summary??{});
  if(!event.created_at||!parsed.success)return [];
  return [{runId:event.run_id,sequence:event.sequence,stage:phaseLabel(event.phase),confirmedAt:event.created_at,
   observed:sanitizeObservedSummary(parsed.data),agentSummary:event.decision_summary??undefined,committedRevision:event.committed_revision??undefined}];
 });
}

export function selectArchitectRuns(runs:AgentRun[],projectId:string|undefined,editor:boolean){
 return editor?runs.filter(run=>projectId?run.project_id===projectId:!run.project_id):runs;
}

/** Use only persisted, validated observations; an absent detail is never a completed task. */
export function summarizeArchitectSession(events: RunEvent[], runId: string) {
 const entries = presentTimeline(activityEntries(events),runId,'activity').rows;
 const counts = [...entries].reverse().find(entry => entry.observed.safe_arguments?.floor_count !== undefined)?.observed.safe_arguments;
 const checks = new Map<string, TimelineEntry['observed']['checks'][number]>();
 for (const entry of entries) for (const check of entry.observed.checks) checks.set(check.code, check);
 return { counts, checks: [...checks.values()],
  operationCount: Math.max(0,...entries.map(entry => entry.observed.safe_arguments?.operation_count ?? 0)),
  batchCount: Math.max(0,...entries.map(entry => entry.observed.safe_arguments?.batch_count ?? 0)),
  hasDetails: entries.some(entry => entry.observed.effects.length || entry.observed.checks.length || entry.agentSummary),
  latestEffect: entries.at(-1)?.observed.effects[0],
  latestStage: entries.at(-1)?.stage,
 };
}
