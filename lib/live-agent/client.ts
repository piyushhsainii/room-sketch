 'use client';
import { useSyncExternalStore } from 'react';
import { createClient } from '@/lib/supabase/client';
import { liveAgentClientEnabled, type AgentRun, type RunEvent } from './types';
type Snapshot={runs:AgentRun[];connected:boolean;loaded:boolean;error:boolean};
const empty:Snapshot={runs:[],connected:false,loaded:false,error:false};
let snapshot=empty;
const listeners=new Set<()=>void>();
let stop:(()=>void)|undefined;
function publish(next:Snapshot){snapshot=next;for(const listener of listeners)listener();}
export function notificationIsNew(value:unknown,runs:AgentRun[]) {
 if(!value || typeof value!=='object')return false;
 const event=value as RunEvent;
 return typeof event.run_id==='string' && Number.isSafeInteger(event.sequence) && event.sequence>0 && event.sequence>(runs.find(run=>run.id===event.run_id)?.sequence ?? 0);
}
function start(){
 const db=createClient();
 const controller=new AbortController();
 let epoch=0,sessionOwner:string|undefined;
 let active=true,inFlight=false,pending=false,channel:ReturnType<typeof db.channel>|undefined;
 async function refresh(notification?: Event | true){
  // Background tabs can still launch the viewer on a new authenticated notification.
  if(!active || (document.hidden && notification!==true))return;
  if(inFlight){pending=true;return;}
  inFlight=true;
  const requestEpoch=epoch;
  try{
   const response=await fetch('/api/live-agent/runs',{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
   if(!response.ok)throw new Error();
   const {runs}=await response.json() as {runs:AgentRun[]};
   if(active && requestEpoch===epoch){
    const reconciled=runs.map(run=>{
     const previous=snapshot.runs.find(old=>old.id===run.id);
     return previous && previous.sequence>run.sequence ? previous : run;
    });
    const changed=reconciled.some(run=>run.committed_revision && run.committed_revision!==snapshot.runs.find(old=>old.id===run.id)?.committed_revision);
    publish({...snapshot,runs:reconciled,loaded:true,error:false});
    if(changed)window.dispatchEvent(new Event('roomsketch:projects-changed'));
   }
  }catch{if(active && requestEpoch===epoch)publish({...snapshot,error:true});}
  finally{inFlight=false;if(pending){pending=false;void refresh();}}
 }
 async function connect(){
  const connectionEpoch=epoch;
  const {data:{session}}=await db.auth.getSession();
  if(!active||connectionEpoch!==epoch||!session)return;
  sessionOwner=session.user.id;
  await db.realtime.setAuth(session.access_token);
  if(!active||connectionEpoch!==epoch)return;
  channel=db.channel('agent-activity:'+session.user.id,{config:{private:true}})
   .on('broadcast',{event:'activity'},({payload})=>{
    if(connectionEpoch===epoch && notificationIsNew(payload,snapshot.runs))void refresh(true);
   }).subscribe(status=>{
    if(!active||connectionEpoch!==epoch)return;
    publish({...snapshot,connected:status==='SUBSCRIBED'});
    if(status==='SUBSCRIBED')void refresh();
   });
 }
 void refresh();void connect().catch(()=>{});
 const {data:{subscription}}=db.auth.onAuthStateChange((event,session)=>{
  if(event==='SIGNED_OUT'){epoch++;sessionOwner=undefined;publish(empty);if(channel)void db.removeChannel(channel);channel=undefined;}
  if(event==='SIGNED_IN'&&session&&sessionOwner!==session.user.id){
   epoch++;sessionOwner=session.user.id;publish(empty);if(channel)void db.removeChannel(channel);channel=undefined;void connect().catch(()=>{});void refresh();
  }
  if(event==='TOKEN_REFRESHED'&&session)void db.realtime.setAuth(session.access_token);
 });
 let ticks=0;
 const timer=window.setInterval(()=>{if(!snapshot.connected||++ticks%6===0)void refresh();},5000);
 window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
 return ()=>{active=false;controller.abort();subscription.unsubscribe();window.clearInterval(timer);
  window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);
  if(channel)void db.removeChannel(channel);publish(empty);};
}
function subscribe(listener:()=>void){
 if(!liveAgentClientEnabled)return ()=>{};
 listeners.add(listener);if(listeners.size===1)stop=start();
 return ()=>{listeners.delete(listener);if(!listeners.size){stop?.();stop=undefined;}};
}
export function useAgentActivity(){return useSyncExternalStore(subscribe,()=>snapshot,()=>empty);}
