'use client';
import { SkeletonHandoff } from '@/components/ui/SkeletonHandoff'
import {watchPath} from '@/lib/live-agent/watch-link';
import {AutoWatch} from './AutoWatch';
import Link from 'next/link';
import {createPortal} from 'react-dom';
import {useEffect,useId,useRef,useState,type ReactNode,type RefObject} from 'react';
import {ArrowUpRight, Check, CircleAlert, Loader2, Sparkles, X} from 'lucide-react';
import {useAgentActivity} from '@/lib/live-agent/client';
import {useRunEvents} from '@/lib/live-agent/useRunEvents';
import {activityEntries,selectArchitectRuns,summarizeArchitectSession} from '@/lib/live-agent/architect-activity';
import {presentTimeline,type TimelineTab} from '@/lib/live-agent/timeline-presentation';
import {liveAgentClientEnabled,phaseLabel,type AgentRun} from '@/lib/live-agent/types';
import styles from './ArchitectAgentMenu.module.css';

type ArchitectTrigger = { buttonRef: RefObject<HTMLButtonElement | null>; onClick: () => void; expanded: boolean; controls?: string };
export function ArchitectAgentMenu({projectId,editor=false,renderTrigger,onOpenChange,onReplay}:{onReplay?:()=>void;projectId?:string;editor?:boolean;renderTrigger?:(props:ArchitectTrigger)=>ReactNode;onOpenChange?:(open:boolean)=>void}){
 const {runs,connected,error}=useAgentActivity();
 const [open,setOpenState]=useState(false);
 function setOpen(value:boolean){setOpenState(value);onOpenChange?.(value);}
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
  const width=Math.min(380,window.innerWidth-24);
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
  style={editor?{position:'fixed',left:anchor.left,top:anchor.top,maxHeight:`calc(100dvh - ${anchor.top+12}px)`}:undefined} className={editor?styles.editorPanel:styles.backdropPanel} onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();close();}}}>
  <div className={styles.panel}>
   <header className={styles.heading}><div><h2 ref={heading} tabIndex={-1} className={styles.title}><Sparkles size={17} aria-hidden="true"/>Architect</h2><p className={styles.subtitle}>Build activity</p></div>
    <button type="button" className={styles.close} aria-label="Close Architect" onClick={close}><X size={16}/></button></header>
   {scoped.length>0&&<div className={styles.runPicker}><label htmlFor={id+'-run'}>Session</label><select id={id+'-run'} value={selected?.id??''} onChange={event=>setSelection(event.target.value)}>
    {scoped.map(run=><option key={run.id} value={run.id}>{phaseLabel(run.phase)} · {new Date(run.created_at).toLocaleString([], {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}</option>)}
   </select></div>}
   <p role="status" className={styles.connection}><span className={`${styles.dot} ${!connected||error?styles.mutedDot:''}`}/>{!liveAgentClientEnabled?'Live activity is not enabled':error?'Reconnecting · checking for updates':connected?'Live activity':'Checking for updates'}</p>
   {selected?<ArchitectSession key={selected.id} run={selected} connected={connected&&!error}/>:<div className={styles.scroll}><div className={styles.empty}>
    <strong>No build activity yet</strong>{liveAgentClientEnabled?'Operations, review results, and saved revisions from your connected agent will appear here.':'Enable live agent activity to see confirmed build steps here.'}
   </div></div>}
   <footer className={styles.footer}>{onReplay ? <button type="button" onClick={()=>{setOpen(false);onReplay();}}>Replay plan in 2D</button> : <Link href={selected ? watchPath(selected) : '/mcp'}>{selected?'Open project':'Agent connections'}<ArrowUpRight size={13}/></Link>}</footer>
  </div>
 </aside>;
 if(renderTrigger)return <>{!editor && <AutoWatch/>}{renderTrigger({buttonRef:trigger,onClick:()=>open?close():show(),expanded:open,controls:open?id:undefined})}{panel?createPortal(panel,document.body):null}</>;
 return <div style={editor?{position:'absolute',left:12,top:12,width:40,height:40,zIndex:45,border:0,background:'transparent'}:undefined} className={editor?styles.dock:undefined}>
  {!editor && <AutoWatch/>}<button ref={trigger} type="button" className={styles.launch} aria-label={open?'Architect activity is open':'Open Architect activity'} aria-expanded={open} aria-controls={open?id:undefined} onClick={()=>open?close():show()}>
   <Sparkles size={16} aria-hidden="true"/>{!editor&&<>Architect{active&&<span className={styles.dot} aria-label="Build in progress"/>}</>}
  </button>{editor&&panel?createPortal(panel,document.body):panel}
 </div>;
}

export function ArchitectSession({run,connected}:{run:AgentRun;connected:boolean}){
 const {events,error,loaded}=useRunEvents(run.id,run.sequence,connected);
 const [tab,setTab]=useState<TimelineTab>('activity');
 const {rows,lastConfirmedAt}=presentTimeline(activityEntries(events),run.id,tab);
 const summary=summarizeArchitectSession(events,run.id);
 const list=useRef<HTMLOListElement>(null);
 const following=useRef(true);
 const pending=['preparing','building','validating','saving'].includes(run.phase);
 const passedChecks=summary.checks.filter(check=>check.status==='passed').length;
 useEffect(()=>{if(following.current)list.current?.lastElementChild?.scrollIntoView({block:'nearest',behavior:'auto'});},[events.length,tab]);
 const metrics=summary.counts&&([
  [summary.counts.floor_count,'floors'],[summary.counts.room_count,'rooms'],[summary.counts.opening_count,'openings'],
  [summary.counts.furniture_count,'furniture items'],[summary.counts.light_count,'lights'],[summary.counts.stair_count,'stairs'],
 ] as const).filter(([count])=>count!==undefined&&count>0);
 return <>
  <section className={styles.overview} aria-label="Build summary">
   <div className={styles.summaryHeading}><span className={`${styles.phase} ${run.phase==='saved'?styles.saved:run.phase==='needs_attention'||run.phase==='conflict'?styles.attention:''}`}>{phaseLabel(run.phase)}</span>
    {summary.operationCount>0&&<span>{summary.operationCount} operations{summary.batchCount>1?` · ${summary.batchCount} batches`:''}</span>}</div>
   <p>{(summary.latestStage===phaseLabel(run.phase)?summary.latestEffect:undefined)??(run.phase==='saved'?'A workspace revision was saved.':run.phase==='preview_ready'?'A preview is available for review.':'Waiting for the next confirmed update.')}</p>
   {metrics&&metrics.length>0&&<p className={styles.metrics}>Draft contains {metrics.map(([count,label])=>`${count} ${count===1?label.replace(/s$/,''):label}`).join(' · ')}</p>}
   {!!summary.checks.length&&<p className={styles.checkSummary}>{passedChecks} {passedChecks===1?'check':'checks'} passed{summary.checks.some(check=>check.status!=='passed')?` · ${summary.checks.filter(check=>check.status!=='passed').length} need review`:''}</p>}
  </section>
  <div role="group" aria-label="Architect log views" className={styles.tabs}>{(['activity','decisions','checks'] as const).map(value=><button type="button" key={value} aria-pressed={tab===value} onClick={()=>setTab(value)}>{value==='decisions'?'Summaries':value==='activity'?'Activity':'Checks'}</button>)}</div>
  {error&&<p role="status" className={styles.error}>{error}</p>}
  <div className={styles.scroll} onScroll={event=>{const node=event.currentTarget;following.current=node.scrollHeight-node.scrollTop-node.clientHeight<60;}}>
   {loaded&&events.length>0&&!summary.hasDetails&&<p className={styles.notice}>Only stage updates were recorded for this session. Detailed operation results are unavailable.</p>}
   <SkeletonHandoff loading={!rows.length && !loaded} label="Loading activity" className="space-y-2 p-3"><div className="ra-skeleton h-12" /><div className="ra-skeleton h-12" /><div className="ra-skeleton h-12" /></SkeletonHandoff>
   {!rows.length&&loaded&&<div className={styles.empty}><strong>{tab==='decisions'?'No agent summaries attached':tab==='checks'?'No check results recorded':'Waiting for activity'}</strong>
    {tab==='decisions'?'Public summaries provided by the agent appear here. Operation results are recorded in Activity.':tab==='checks'?'Checks appear after the server completes a review.':`Last confirmed status: ${phaseLabel(run.phase)}.`}</div>}
   <ol className={styles.log} ref={list} aria-label="Confirmed build events">{rows.map((entry,index)=>{
    const current=tab==='activity'&&index===rows.length-1&&pending;
    const attention=entry.observed.error_code||entry.observed.checks.some(check=>check.status!=='passed');
    const StatusIcon=attention?CircleAlert:current?Loader2:Check;
    return <li key={entry.sequence} className={styles.entry} data-state={attention?'attention':current?'active':'complete'}>
     <span className={styles.eventIcon}><StatusIcon size={14} className={current&&!attention?styles.loader:undefined}/></span>
     <div className={styles.eventBody}><div className={styles.entryHead}><h3>{entry.stage}</h3><time dateTime={entry.confirmedAt}>{new Date(entry.confirmedAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})}</time></div>
     {tab==='activity'&&<>{entry.observed.effects.map((effect,i)=><p key={i}>{effect}</p>)}
      {entry.observed.elapsed_ms!==undefined&&<span className={styles.duration}>{(entry.observed.elapsed_ms/1000).toFixed(1)}s from request</span>}
      {entry.committedRevision&&<code>Revision {entry.committedRevision.slice(0,8)} saved</code>}</>}
     {tab==='decisions'&&<><span className={styles.reason}>Provided by agent</span><p>{entry.agentSummary}</p></>}
     {tab==='checks'&&entry.observed.checks.map((check,i)=><p key={i} className={styles.check} data-status={check.status}><strong>{check.status==='passed'?'Passed':check.status==='warning'?'Review':'Failed'}</strong>{check.summary}</p>)}
     {entry.observed.error_code&&<p className={styles.error}>Needs attention · {entry.observed.error_code.replaceAll('_',' ')}</p>}
     </div>
    </li>;
   })}</ol>
   {lastConfirmedAt&&<p className={styles.lastConfirmed}>Updated {new Date(lastConfirmedAt).toLocaleTimeString()}</p>}
  </div>
 </>;
}
