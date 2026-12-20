'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {Box,ScanLine,SquareSplitHorizontal} from 'lucide-react';
import type {InspectionMode} from './mesh/inspection-wall';
import styles from './CompactInspectionModes.module.css';
const choices=[{mode:'solid',label:'Solid',icon:Box},{mode:'cutaway',label:'Cutaway',icon:SquareSplitHorizontal},{mode:'xray',label:'X-Ray',icon:ScanLine}] as const;
export const INSPECTION_COLLAPSE_DELAY=650;
export function CompactInspectionModes({mode,onMode,shortcutsEnabled=true}:{mode:InspectionMode;onMode:(mode:InspectionMode)=>void;shortcutsEnabled?:boolean}) {
 const [expanded,setExpanded]=useState(false);
 const timer=useRef<ReturnType<typeof setTimeout>>(undefined);
 const keyboardFocus=useRef(false);
 const trigger=useRef<HTMLButtonElement>(null);
 const id=useId();
 const selected=choices.find(choice=>choice.mode===mode)??choices[0];
 const Icon=selected.icon;
 const cancel=()=>clearTimeout(timer.current);
 const open=()=>{cancel();setExpanded(true);};
 const delayClose=()=>{cancel();if(!keyboardFocus.current)timer.current=setTimeout(()=>setExpanded(false),INSPECTION_COLLAPSE_DELAY);};
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 return <div role="group" aria-label="3D view mode" className={styles.control}
  onPointerEnter={event=>{if(event.pointerType!=='touch')open();}} onPointerLeave={delayClose}
  onPointerDownCapture={()=>{keyboardFocus.current=false;}}
  onFocusCapture={event=>{if(event.target.matches(':focus-visible')){keyboardFocus.current=true;open();}}}
  onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget)){keyboardFocus.current=false;delayClose();}}}
  onKeyDown={event=>{
   keyboardFocus.current=true;
   if(event.key==='Escape'){event.stopPropagation();cancel();trigger.current?.focus();setExpanded(false);keyboardFocus.current=false;}
  }}>
  <button ref={trigger} type="button" aria-pressed="true" aria-expanded={expanded} aria-controls={id}
   title={`${selected.label} · Expand inspection modes${shortcutsEnabled?' · X to cycle views':''}`} className={styles.active}
   onClick={()=>{cancel();setExpanded(value=>!value);}}><Icon size={14} aria-hidden="true"/>{selected.label}</button>
  <div id={id} className={`${styles.options} ${expanded?styles.expanded:''}`} inert={!expanded} aria-hidden={!expanded}>
   <div className={styles.clip}><div className={styles.row}>
    {choices.filter(choice=>choice.mode!==mode).map(({mode:value,label,icon:OptionIcon})=><button key={value} type="button"
     aria-pressed="false" className={styles.option} onClick={event=>{
      onMode(value);trigger.current?.focus();
      if(event.detail>0){keyboardFocus.current=false;delayClose();}
     }}><OptionIcon size={14} aria-hidden="true"/>{label}</button>)}
   </div></div>
  </div>
 </div>;
}
