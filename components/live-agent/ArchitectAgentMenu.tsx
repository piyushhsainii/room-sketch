'use client';
import Link from 'next/link';
import {createPortal} from 'react-dom';
import {useEffect,useId,useRef,useState} from 'react';
import {ArrowUpRight, Check, CircleAlert, Loader2, Sparkles, X} from 'lucide-react';
import {useAgentActivity} from '@/lib/live-agent/client';
import {useRunEvents} from '@/lib/live-agent/useRunEvents';
import {activityEntries,selectArchitectRuns} from '@/lib/live-agent/architect-activity';
import {presentTimeline,type TimelineTab} from '@/lib/live-agent/timeline-presentation';
import {liveAgentClientEnabled,phaseLabel,type AgentRun} from '@/lib/live-agent/types';
import styles from './ArchitectAgentMenu.module.css';
export function ArchitectAgentMenu({projectId,editor=false}:{projectId?:string;editor?:boolean}){
 const {runs,connected,error}=useAgentActivity();
 const [open,setOpen]=useState(false);
 const [selection,setSelection]=useState('');
 const [anchor,setAnchor]=useState({left:12,top:80});
 const trigger=useRef<HTMLButtonElement>(null);
 const heading=useRef<HTMLHeadingElement>(null);
 const id=useId();
 const scoped=selectArchitectRuns(runs,projectId,editor);
 const selected=scoped.find(run=>run.id===selection)??scoped[0];
 const active=scoped.some(run=>!['saved','inactive','needs_attention','conflict','preview_ready'].includes(run.phase));
 useEffect(()=>{if(open)heading.current?.focus();},[open]);
 function positionPanel(){
  const rect=trigger.current?.getBoundingClientRect();if(!rect)return;
  const width=Math.min(352,window.innerWidth-24);
  setAnchor({left:window.innerWidth<900?12:Math.max(12,Math.min(rect.right+8,window.innerWidth-width-12)),top:Math.max(12,Math.min(window.innerWidth<900?rect.bottom+8:rect.top,window.innerHeight-280))});
 }
 useEffect(()=>{
  if(!open||!editor)return;
  window.addEventListener('resize',positionPanel);
  return ()=>window.removeEventListener('resize',positionPanel);
 },[open,editor]);
 function show(){positionPanel();setOpen(true);}
 function close(){setOpen(false);requestAnimationFrame(()=>trigger.current?.focus());}
 const panel=open&&<aside id={id} role="dialog" aria-modal="false" aria-label="Architect agent activity"
  style={editor?{position:'fixed',left:anchor.left,top:anchor.top}:undefined} className={editor?styles.editorPanel:styles.backdropPanel} onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();close();}}}>
  <div className={styles.panel}>
   <header className={styles.heading}><h2 ref={heading} tabIndex={-1} className={styles.title}><Sparkles size={16} aria-hidden="true"/>Architect</h2>
    <button type="button" className={styles.close} aria-label="Close Architect" onClick={close}><X size={16}/></button></header>
   {scoped.length>0&&<div className={styles.runPicker}><label htmlFor={id+'-run'}>Build session</label><select id={id+'-run'} value={selected?.id??''} onChange={event=>setSelection(event.target.value)}>
    {scoped.map(run=><option key={run.id} value={run.id}>{phaseLabel(run.phase)} · {new Date(run.created_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} · {run.id.slice(0,6)}</option>)}
   </select></div>}
   <p role="status" className={styles.connection}><span className={`${styles.dot} ${!connected||error?styles.mutedDot:''}`}/>{!liveAgentClientEnabled?'Live activity is not enabled':error?'Reconnecting to activity':connected?'Live · Server-confirmed activity':'Connecting to activity'}</p>
   {selected?<ArchitectSession key={selected.id} run={selected} connected={connected&&!error}/>:<div className={styles.scroll}><div className={styles.empty}>
    <strong>No build activity yet</strong>{liveAgentClientEnabled?'Your agent’s build steps, checks, and saved updates will appear here as they happen.':'Enable live agent activity to see confirmed build steps here.'}
   </div></div>}
   <footer className={styles.footer}><p>{selected?.phase==='saved'?'The build is saved. You can continue editing your workspace.':'Run your next build from your connected agent. Confirmed work appears here live.'}</p>
    <Link href={selected?'/agent/runs/'+selected.id:'/mcp'}>{selected?'Watch this build':'Agent connections'}<ArrowUpRight size={13}/></Link></footer>
  </div>
 </aside>;
 return <div style={editor?{position:'absolute',left:12,top:12,width:40,height:40,zIndex:45,border:0,background:'transparent'}:undefined} className={editor?styles.dock:undefined}>
  <button ref={trigger} type="button" className={styles.launch} aria-label={open?'Architect activity is open':'Open Architect activity'} aria-expanded={open} aria-controls={open?id:undefined} onClick={()=>open?close():show()}>
   <Sparkles size={16} aria-hidden="true"/>{!editor&&<>Architect{active&&<span className={styles.dot} aria-label="Build in progress"/>}</>}
  </button>{editor&&panel?createPortal(panel,document.body):panel}
 </div>;
}
function ArchitectSession({run,connected}:{run:AgentRun;connected:boolean}){
 const {events,error,loaded}=useRunEvents(run.id,run.sequence,connected);
 const [tab,setTab]=useState<TimelineTab>('activity');
 const {rows,lastConfirmedAt}=presentTimeline(activityEntries(events),run.id,tab);
 const list=useRef<HTMLOListElement>(null);
 const following=useRef(true);
 useEffect(()=>{if(following.current)list.current?.lastElementChild?.scrollIntoView({block:'nearest',behavior:'auto'});},[events.length,tab]);
 return <>
  <div role="group" aria-label="Architect log views" className={styles.tabs}>{(['activity','decisions','checks'] as const).map(value=><button type="button" key={value} aria-pressed={tab===value} onClick={()=>setTab(value)}>{value[0].toUpperCase()+value.slice(1)}</button>)}</div>
  {error&&<p role="status" className={styles.error}>{error}</p>}
  <div className={styles.scroll} onScroll={event=>{const node=event.currentTarget;following.current=node.scrollHeight-node.scrollTop-node.clientHeight<60;}}>
   {!rows.length&&<div className={styles.empty}><strong>{!loaded?'Loading confirmed activity':tab==='decisions'?'No agent summaries yet':tab==='checks'?'No confirmed checks yet':'Waiting for confirmed activity'}</strong>
    {tab==='decisions'?'Agent-supplied summaries will be labeled separately from verified work.':`Last confirmed status: ${phaseLabel(run.phase)}.`}</div>}
   <ol className={styles.log} ref={list} aria-label="Confirmed build events">{rows.map((entry,index)=>{
    const current=tab==='activity'&&index===rows.length-1&&['preparing','building','validating','saving'].includes(run.phase);
    const attention=entry.observed.error_code||entry.observed.checks.some(check=>check.status==='failed');
    const StatusIcon=attention?CircleAlert:current?Loader2:Check;
    return <li key={entry.sequence} className={styles.entry}><h3 className={styles.entryHead}><StatusIcon size={15} className={current?styles.loader:undefined}/>{entry.stage}</h3>
     {tab==='activity'&&<>{entry.observed.effects.map((effect,i)=><p key={i}>{effect}</p>)}
      {entry.observed.safe_arguments&&<code>{Object.entries(entry.observed.safe_arguments).map(([key,value])=>`${key.replaceAll('_',' ')}: ${String(value)}`).join(' · ')}</code>}
      {entry.observed.elapsed_ms!==undefined&&<p>{(entry.observed.elapsed_ms/1000).toFixed(1)} seconds</p>}
      {entry.committedRevision&&<code>Saved revision {entry.committedRevision.slice(0,8)}</code>}</>}
     {tab==='decisions'&&<><p className={styles.reason}>Agent-supplied summary</p><p>{entry.agentSummary}</p></>}
     {tab==='checks'&&entry.observed.checks.map((check,i)=><p key={i}>{check.status} · {check.summary}</p>)}
     {entry.observed.error_code&&<p>Needs attention · {entry.observed.error_code.replaceAll('_',' ')}</p>}
     <time dateTime={entry.confirmedAt}>{new Date(entry.confirmedAt).toLocaleTimeString()}</time>
    </li>;
   })}</ol>
   {lastConfirmedAt&&<p className={styles.reason}>Last confirmed {new Date(lastConfirmedAt).toLocaleTimeString()}</p>}
  </div>
 </>;
}
