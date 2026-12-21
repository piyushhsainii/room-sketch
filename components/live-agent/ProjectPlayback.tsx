'use client';

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { CheckpointFollower, fetchCheckpoint } from '@/lib/live-agent/checkpoint-client';
import type { LiveCheckpoint } from '@/lib/live-agent/checkpoint-types';
import { phaseLabel, type AgentRun } from '@/lib/live-agent/types';
import type { ProjectFloorPlan } from '@/components/workspace/lib/floor-data';
import { LiveDrawing } from './LiveDrawing';

export type ProjectPlaybackProps = {
  run?: AgentRun;
  provisional?: boolean;
  onExit: () => void;
  onFinish: () => void;
};
const noOrder: string[] = [];

export function ProjectPlayback({run,provisional,onExit,onFinish,canvas,plan}: ProjectPlaybackProps & {
  canvas:RefObject<HTMLCanvasElement|null>; plan:ProjectFloorPlan;
}) {
  const [following,setFollowing] = useState(true);
  const [snapshot,setSnapshot] = useState<LiveCheckpoint>();
  const [failure,setFailure] = useState(false);
  const [finished,setFinished] = useState('');
  const [page,setPage] = useState(0);
  const follower = useRef<CheckpointFollower|null>(null);
  const runId = run?.id;
  const version = run?.checkpoint_version ?? 0;
  const current = runId && snapshot?.runId===runId ? snapshot : undefined;
  const shown = run ? current?.document.projectFloorPlan : plan;
  const floors = shown?.floors ?? [];
  const floor = floors[Math.min(page, floors.length-1)];
  const token = [runId,current?.version,floor?.id].join('/');
  const done = finished===token && !!floor;
  const saved = run?.phase==='saved';
  const ready = !run || (saved && current?.version===version);
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(()=>{
    // Allow camera controls, but keep edits, shortcuts and saves off the draft.
    const siblings:HTMLElement[] = [];
    let child:HTMLElement|null = root.current;
    while (child?.parentElement) {
      const parent:HTMLElement = child.parentElement;
      for (const node of parent.children) {
        if (node!==child && node instanceof HTMLElement && !node.inert) {
          node.inert=true;
          siblings.push(node);
        }
      }
      if (parent.hasAttribute('data-project-editor')) break;
      child=parent;
    }
    function keyboard(event:KeyboardEvent) {
      if (event.key==='Escape') onExit();
      if (!['Tab','Enter',' '].includes(event.key)) event.stopImmediatePropagation();
    }
    window.addEventListener('keydown',keyboard,true);
    return ()=>{
      window.removeEventListener('keydown',keyboard,true);
      for (const node of siblings) node.inert=false;
    };
  },[onExit]);

  useEffect(()=>{
    if (!runId) return;
    const sync=new CheckpointFollower({
      read:(after,signal)=>fetchCheckpoint(runId,after,signal),
      apply:next=>{setSnapshot(next);setFailure(false);},
      error:()=>setFailure(true), healthy:()=>setFailure(false),
    });
    follower.current=sync;
    const visibility=()=>sync.setHidden(document.hidden);
    document.addEventListener('visibilitychange',visibility);
    visibility();
    const timer=window.setInterval(()=>sync.refresh(),5000);
    return ()=>{sync.stop();follower.current=null;clearInterval(timer);document.removeEventListener('visibilitychange',visibility);};
  },[runId]);
  useEffect(()=>{follower.current?.refresh(version);},[version,runId]);

  useEffect(()=>{
    if (!following) return;
    if (saved && (!version || failure)) {
      const timer=setTimeout(onFinish,1000);
      return ()=>clearTimeout(timer);
    }
    if (!done) return;
    const timer=setTimeout(()=>{
      if (page+1<floors.length) setPage(page+1);
      else if (ready) onFinish();
    },650);
    return ()=>clearTimeout(timer);
  },[done,ready,following,page,floors.length,onFinish,saved,version,failure]);

  return <div ref={root} className="absolute inset-0 z-[65]">
    {floor && <LiveDrawing key={floor.id} editorCanvas={canvas} fp={floor.state}
      order={current?.affectedEntityIds ?? noOrder} following={following} pause={()=>setFollowing(false)}
      saved={!run} onComplete={()=>setFinished(token)} />}
    <div className="absolute inset-x-3 top-3 z-40 flex flex-wrap items-center justify-center gap-3 text-xs">
      <div role="status" className="rounded-full bg-neutral-900 px-4 py-2 text-white">
        {run ? phaseLabel(run.phase) : 'Project replay'} · 2D {floor && ' · '+floor.label}
        {failure && ' · Reconnecting'}
      </div>
      <button className="rounded-full bg-white px-4 py-2 shadow" onClick={()=>setFollowing(!following)}>
        {following ? 'Following AI' : 'Follow AI'}
      </button>
      {saved && <button className="rounded-full bg-white px-4 py-2 shadow" onClick={onFinish}>View saved 3D</button>}
      <button className="rounded-full bg-white px-4 py-2 shadow" onClick={onExit}>{provisional ? 'Back to projects' : 'Return to editing'}</button>
    </div>
  </div>;
}
