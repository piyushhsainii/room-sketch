'use client';
import {useEffect,useRef,useState} from 'react';
import type {RunEvent} from './types';
import {mergeRunEvents} from './architect-activity';
// Notifications remain hints; log entries always come from the authenticated feed.
export function useRunEvents(runId:string,sequence:number,connected:boolean){
 const [events,setEvents]=useState<RunEvent[]>([]);
 const [error,setError]=useState('');
 const [loaded,setLoaded]=useState(false);
 const cursor=useRef(0);
 useEffect(()=>{
  const abort=new AbortController();let inFlight=false;
  async function refresh(){
   if(document.hidden||inFlight)return;
   inFlight=true;
   try{
    let more=true,pages=0;
    while(more&&!abort.signal.aborted&&pages++<10){
     const response=await fetch('/api/live-agent/runs?'+new URLSearchParams({run_id:runId,after:String(cursor.current)}),{cache:'no-store',signal:abort.signal});
     if(!response.ok)throw new Error(response.status===404?'This build is no longer available.':'Activity is reconnecting. Your work is safe.');
     const data=await response.json() as {events:RunEvent[];has_more:boolean};
     if(abort.signal.aborted)return;
     const valid=mergeRunEvents([],data.events,runId);
     setEvents(current=>mergeRunEvents(current,valid,runId));
     const next=valid.at(-1)?.sequence??cursor.current;
     more=data.has_more&&next>cursor.current;cursor.current=next;
     setLoaded(true);setError('');
    }
   }catch(cause){if(!abort.signal.aborted)setError(cause instanceof Error?cause.message:'Activity is unavailable.');}
   finally{inFlight=false;}
  }
  void refresh();const timer=window.setInterval(()=>void refresh(),connected?30000:5000);
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return ()=>{abort.abort();clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[runId,sequence,connected]);
 return {events,error,loaded};
}
