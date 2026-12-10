import { mergeRunEvents } from './architect-activity';
import { runPhases, type AgentRun, type RunEvent } from './types';
export type RunFeedState = { run?: AgentRun; events: RunEvent[]; loaded: boolean; error: string; status?: number };
export type RunPage = { run: AgentRun; events: RunEvent[]; has_more: boolean };
export async function readRunPage(runId: string, after: number, signal: AbortSignal): Promise<RunPage> {
 const response = await fetch('/api/live-agent/runs?' + new URLSearchParams({run_id:runId,after:String(after)}), {
  cache:'no-store', credentials:'same-origin', signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),
 });
 if (!response.ok) throw Object.assign(new Error(response.status === 401 ? 'Sign in again to view this build.' :
  response.status === 404 ? 'This build is unavailable or you do not have access.' : 'Activity refresh failed. Retrying.'), {status:response.status});
 return response.json();
}
/** Broadcasts are hints. Only authenticated pages advance the cursor or confirm a save. */
export class RunFeed {
 private state: RunFeedState = {events:[],loaded:false,error:''};
 private cursor = 0;
 private stopped = false;
 private pending = false;
 private controller?: AbortController;
 constructor(private runId:string, private publish:(state:RunFeedState)=>void, private read = readRunPage) {}
 stop() { this.stopped=true; this.controller?.abort(); }
 async refresh() {
  if (this.stopped) return;
  if (this.controller) { this.pending=true; return; }
  const controller=new AbortController(); this.controller=controller;
  try {
   let more=true;
   for(let page=0;more && page<10;page++) {
    const data=await this.read(this.runId,this.cursor,controller.signal);
    if(this.stopped || controller.signal.aborted) return;
    if(data.run?.id!==this.runId || !Number.isSafeInteger(data.run.sequence) || !runPhases.includes(data.run.phase) || !Array.isArray(data.events)) throw new Error('Invalid activity response. Retrying.');
    const valid=mergeRunEvents([],data.events,this.runId).filter(event=>runPhases.includes(event.phase));
    const next=Math.max(this.cursor,...valid.map(event=>event.sequence));
    if(data.has_more && next<=this.cursor) throw new Error('Activity catch-up stalled. Retrying.');
    this.state={run:!this.state.run || data.run.sequence>=this.state.run.sequence ? data.run : this.state.run,
     events:mergeRunEvents(this.state.events,valid,this.runId),loaded:true,error:''};
    this.cursor=next; more=data.has_more;
    this.publish(this.state);
   }
  } catch(error) {
   if(!this.stopped && !controller.signal.aborted) {
    this.state={...this.state,error:error instanceof Error?error.message:'Activity unavailable. Retrying.',
     status:typeof error==='object' && error && 'status' in error ? Number(error.status) : undefined};
    this.publish(this.state);
   }
  } finally {
   this.controller=undefined;
   if(this.pending && !this.stopped) { this.pending=false; void this.refresh(); }
  }
 }
}
export function runFreshness(run:AgentRun, now=Date.now()) {
 if(run.phase==='saved') return 'completed';
 if(run.phase==='needs_attention' || run.phase==='conflict') return 'attention';
 if(run.phase==='inactive' || Date.parse(run.expires_at)<=now) return 'inactive';
 return now-Date.parse(run.updated_at)>120000 ? 'stale' : 'active';
}
