'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAgentActivity } from '@/lib/live-agent/client';
import { incomingBuild, watchPath } from '@/lib/live-agent/watch-link';

export function AutoWatch({projectId}:{projectId?:string}) {
  const {runs,loaded} = useAgentActivity();
  const known = useRef<Set<string>|null>(null);
  const [blocked,setBlocked] = useState('');
  useEffect(()=>{
    if (!loaded) { known.current=null; return; }
    const run = known.current && incomingBuild(runs,known.current,projectId);
    known.current = new Set(runs.map(item=>item.id));
    if (!run) return;
    const path = watchPath(run);
    const key = 'roomsketch-watch:'+path;
    function open() {
      try {
        const previous = localStorage.getItem('roomsketch-last-watch');
        if (previous === run!.id) return;
        const tab = window.open(path,'RoomSketch-'+(run!.project_id ?? run!.id));
        if (!tab) { setBlocked(path); return; }
        localStorage.setItem('roomsketch-last-watch',run!.id);
        setBlocked('');
      } catch { setBlocked(path); }
    }
    if (navigator.locks) void navigator.locks.request(key,{ifAvailable:true},lock=>{if(lock)open();});
    else open();
  },[runs,loaded,projectId]);
  return blocked ? createPortal(<div className="fixed bottom-6 left-1/2 z-[999] flex -translate-x-1/2 items-center gap-5 rounded-xl bg-neutral-900 px-5 py-3 text-sm text-white shadow-lg">
    <a href={blocked} target="_blank" rel="noopener" onClick={()=>setBlocked('')}>MCP build started · Watch live ↗</a>
    <button aria-label="Dismiss live build" onClick={()=>setBlocked('')}>×</button>
  </div>,document.body) : null;
}
