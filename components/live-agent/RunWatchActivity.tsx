'use client';
import { SkeletonHandoff } from '@/components/ui/SkeletonHandoff'
import Link from 'next/link';
import {useAgentActivity} from '@/lib/live-agent/client';
import {useRunFeed} from '@/lib/live-agent/useRunEvents';
import {phaseLabel} from '@/lib/live-agent/types';
import {activityEntries} from '@/lib/live-agent/architect-activity';
import {runFreshness} from '@/lib/live-agent/run-feed';
import {RunTimelinePanel} from './RunTimelinePanel';
export function RunWatchActivity({runId,timeline=false}:{runId:string;timeline?:boolean}) {
 const {runs,connected}=useAgentActivity();
 const hint=runs.find(run=>run.id===runId);
 const {run,events,loaded,error,status,retry}=useRunFeed(runId,hint?.sequence??0,connected);
 return <RunWatchActivityContent {...{runId,timeline,run,events,loaded,error,status,retry,connected}}/>;
}
export function RunWatchActivityContent({runId,timeline=false,run,events,loaded,error,status,retry,connected}:
 {runId:string;timeline?:boolean;connected:boolean;retry:()=>void}&import('@/lib/live-agent/run-feed').RunFeedState) {
 const freshness=run?runFreshness(run):undefined;
 return <section className="mx-auto max-w-4xl p-6 text-slate-900" aria-label="Build activity">
  <Link href="/dashboard" className="underline">Back to dashboard</Link>
  <h1 className="mt-4 text-2xl font-semibold">Watch build</h1>
  <SkeletonHandoff loading={!loaded && !error} label="Loading build activity" className="my-4 space-y-3"><div className="ra-skeleton h-5 w-1/2" /><div className="ra-skeleton h-14" /><div className="ra-skeleton h-14" /></SkeletonHandoff>
  {error&&<div role="alert" className="my-4"><p>{error}</p>{status===401?<Link href="/login" className="underline">Sign in</Link>:<button type="button" onClick={retry} className="underline">Retry activity</button>}
   {run&&<p>Showing the last confirmed activity.</p>}</div>}
  {run&&<>
   <p role="status" className="my-4">{phaseLabel(run.phase)} · {freshness==='completed'?'Build completed':freshness==='inactive'?'Build inactive':freshness==='attention'?'Build needs attention':freshness==='stale'?'No recent build updates':connected&&!error?'Receiving live updates':'Checking for updates'}</p>
   <p className="text-xs text-neutral-500">Last confirmed update: <time dateTime={run.updated_at}>{new Date(run.updated_at).toLocaleString()}</time></p>
   {!events.length&&<p className="my-4">{freshness==='active'?'Waiting for the first confirmed build step.':'No activity details were recorded for this build.'}</p>}
   {timeline?<RunTimelinePanel runId={runId} entries={activityEntries(events)} connection={freshness==='active'&&!error?(connected?'live':'reconnecting'):'offline'}/>:
    <ol className="my-4 grid gap-3">{events.map(event=><li key={event.sequence}>{event.sequence}. {phaseLabel(event.phase)}{event.committed_revision&&<span> · Saved revision {event.committed_revision}</span>}</li>)}</ol>}
   {run.committed_revision&&<p className="my-4 break-all">Confirmed saved revision: {run.committed_revision}</p>}
   {run.project_id&&<Link className="my-4 inline-block underline" href={'/projects/'+encodeURIComponent(run.project_id)}>{run.committed_revision?'Open saved project':'Open project'}</Link>}
   {!run.project_id&&<p className="my-4">This build has not created a saved project yet.</p>}
  </>}
 </section>;
}
