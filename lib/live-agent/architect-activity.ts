import {observedSummarySchema} from './continuity-validation';
import {phaseLabel,type AgentRun,type RunEvent} from './types';
import type {TimelineEntry} from './timeline-presentation';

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
   observed:parsed.data,agentSummary:event.decision_summary??undefined,committedRevision:event.committed_revision??undefined}];
 });
}

export function selectArchitectRuns(runs:AgentRun[],projectId:string|undefined,editor:boolean){
 return editor?runs.filter(run=>projectId?run.project_id===projectId:!run.project_id):runs;
}
