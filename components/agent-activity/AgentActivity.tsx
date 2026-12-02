'use client';
import Link from 'next/link';
import { RunTimelinePanel } from '@/components/live-agent/RunTimelinePanel';
import { sanitizeObservedSummary } from '@/lib/live-agent/continuity-validation';
import {useEffect,useState} from 'react';
import {useAgentActivity} from '@/lib/live-agent/client';
import {liveAgentClientEnabled,phaseLabel,type AgentRun,type RunEvent} from '@/lib/live-agent/types';
export function AgentActivity(){
 const {runs,loaded,error,connected}=useAgentActivity();
 if(!liveAgentClientEnabled)return null;
 return <section aria-label="AI Activity" className="mx-4 my-4 rounded-xl border border-black/10 bg-white p-4 text-slate-900 sm:mx-9">
  <h2 className="font-semibold">AI Activity</h2>
  <p className="text-xs text-slate-600">{error?'Activity is reconnecting':connected?'Live updates':'Checking for updates'}</p>
  {loaded&&!runs.length&&<p className="mt-2 text-sm">Agent builds will appear here.</p>}
  <ul className="mt-2 grid gap-2">{runs.slice(0,8).map(run=><li key={run.id} className="flex flex-wrap justify-between gap-2 text-sm">
   <Link className="underline" href={'/agent/runs/'+run.id}>Watch build · {run.id.slice(0,8)}</Link>
   <span>{phaseLabel(run.phase)}</span>
  </li>)}</ul>
 </section>;
}
export function AgentProjectBadge({projectId}:{projectId:string}){
 const {runs}=useAgentActivity();
 const run=runs.find(item=>item.project_id===projectId);
 if(!liveAgentClientEnabled||!run)return null;
 return <span className="rounded bg-blue-50 px-2 py-1 text-xs text-blue-900" aria-label="AI build status">AI · {phaseLabel(run.phase)}</span>;
}
export function AgentRunWatch({runId, timeline = false}:{runId:string; timeline?:boolean}){
 return <AgentRunActivity key={runId} runId={runId} timeline={timeline}/>;
}
function AgentRunActivity({runId, timeline}:{runId:string; timeline:boolean}){
 const {runs,connected}=useAgentActivity();
 const latest=runs.find(run=>run.id===runId);
 const [run,setRun]=useState<AgentRun>();
 const [events,setEvents]=useState<RunEvent[]>([]);
 const [error,setError]=useState('');
 useEffect(()=>{
  const abort=new AbortController();
  let inFlight=false;
  async function load(){
   if(inFlight)return;
   inFlight=true;
   try{
    let after=0,more=true;
    const all:RunEvent[]=[];
    while(more && !abort.signal.aborted){
     const response=await fetch('/api/live-agent/runs?'+new URLSearchParams({run_id:runId,after:String(after)}),{cache:'no-store',signal:abort.signal});
     if(!response.ok)throw new Error(response.status===404?'Run unavailable.':'Activity temporarily unavailable.');
     const data=await response.json() as {run:AgentRun;events:RunEvent[];has_more:boolean};
     all.push(...data.events);more=data.has_more;after=all.at(-1)?.sequence??0;
     if(!abort.signal.aborted){setRun(data.run);setEvents([...all]);setError('');}
    }
   }catch(cause){if(!abort.signal.aborted)setError(cause instanceof Error?cause.message:'Activity unavailable.');}
   finally{inFlight=false;}
  }
  void load();const timer=window.setInterval(()=>{if(!document.hidden)void load();},connected?30000:5000);
  return ()=>{abort.abort();window.clearInterval(timer);};
 },[runId,latest?.sequence,connected]);
 if(!liveAgentClientEnabled)return <p>Live activity is unavailable.</p>;
 if (timeline) {
  const entries = events.flatMap(event => event.created_at ? [{
   runId: event.run_id,
   sequence: event.sequence,
   stage: phaseLabel(event.phase),
   confirmedAt: event.created_at,
   agentSummary: event.decision_summary ?? undefined,
   observed: event.observed_summary ?? sanitizeObservedSummary({
    effects: event.phase === 'preview_ready' ? ['Draft preview is ready.'] : [],
   }),
   committedRevision: event.committed_revision ?? undefined,
  }] : []);
  return <div className="text-slate-900">
   {error && <p role="status" className="px-4 pt-4">{error}</p>}
   <RunTimelinePanel runId={runId} entries={entries} connection={connected && !error ? 'live' : 'reconnecting'}/>
  </div>;
 }
 return <main className="mx-auto max-w-4xl p-6 text-slate-900"><Link href="/dashboard" className="underline">Back to dashboard</Link>
  <h1 className="mt-4 text-2xl font-semibold">Watch build</h1>
  {error&&<p role="status">{error}</p>}
  {run&&<><p role="status" className="my-4">{phaseLabel(run.phase)}</p>
   <ol className="grid gap-3">{events.map(event=><li key={event.sequence}>{event.sequence}. {phaseLabel(event.phase)}{event.created_at&&<time className="ml-3 text-xs">{new Date(event.created_at).toLocaleTimeString()}</time>}</li>)}</ol>
   {run.project_id&&<Link className="mt-6 inline-block underline" href={'/projects/'+run.project_id}>Open saved project</Link>}
   {!run.project_id&&<p className="mt-6 text-sm">This build has not created a saved project yet.</p>}
  </>}
 </main>;
}
