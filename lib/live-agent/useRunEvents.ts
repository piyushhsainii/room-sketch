'use client';
import {useEffect,useRef,useState} from 'react';
import {RunFeed,type RunFeedState} from './run-feed';
const empty:RunFeedState={events:[],loaded:false,error:''};
export function useRunEvents(runId:string,sequence:number,connected:boolean){
 const {events,error,loaded}=useRunFeed(runId,sequence,connected);
 return {events,error,loaded};
}
export function useRunFeed(runId:string,sequence:number,connected:boolean){
 const [state,setState]=useState<RunFeedState & {runId?:string}>(empty);
 const feed=useRef<RunFeed|null>(null);
 useEffect(()=>{
  const sync=new RunFeed(runId,next=>setState({...next,runId}));feed.current=sync;
  const refresh=()=>{if(!document.hidden)void sync.refresh();};
  refresh();const timer=window.setInterval(refresh,5000);
  window.addEventListener('focus',refresh);window.addEventListener('online',refresh);document.addEventListener('visibilitychange',refresh);
  return ()=>{sync.stop();feed.current=null;clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[runId]);
 useEffect(()=>{if(!document.hidden)void feed.current?.refresh();},[sequence,connected]);
 return {...(state.runId===runId?state:empty),retry:()=>void feed.current?.refresh()};
}
