"use client";

import {useEffect,useEffectEvent,useId,useRef,useState,useLayoutEffect,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {CloudSun,MoonStar,X} from 'lucide-react';
import styles from './WeatherControl.module.css';

function describeTime(value:number){
 const minutes=((Math.round(value*60)%1440)+1440)%1440;
 const hour=minutes/60;
 return {clock:`${Math.floor(minutes/60).toString().padStart(2,'0')}:${(minutes%60).toString().padStart(2,'0')}`,
  period:hour<5||hour>=21?'Night':hour<8?'Dawn':hour<11?'Morning':hour<15?'Midday':hour<18?'Afternoon':'Evening',night:hour<6||hour>19.5};
}

export function WeatherControl({time,heading,open,onToggle,onOpenCompass,onClose,children,shortcutsEnabled=true}:{
 time:number;heading:number;open:boolean;onToggle:()=>void;onOpenCompass:()=>void;onClose:()=>void;children:ReactNode;shortcutsEnabled?:boolean;
}){
 const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),title=useRef<HTMLHeadingElement>(null);
 const panel=useRef<HTMLElement>(null);
 const [anchor,setAnchor]=useState({left:12,bottom:64,maxHeight:600});
 const id=useId();const {clock,period,night}=describeTime(time);const WeatherIcon=night?MoonStar:CloudSun;
 const closeFromOutside=useEffectEvent(onClose),toggleFromShortcut=useEffectEvent(onToggle);
 useLayoutEffect(()=>{
  if(!open)return;
  function position(){
   const rect=root.current?.getBoundingClientRect();if(!rect)return;
   const width=Math.min(320,window.innerWidth-24);
   const bottom=Math.max(12,Math.min(window.innerHeight-180,window.innerHeight-rect.top+12));
   setAnchor({left:Math.max(12,Math.min(rect.right-width,window.innerWidth-width-12)),bottom,maxHeight:Math.min(600,window.innerHeight-bottom-12)});
  }
  position();window.addEventListener('resize',position);window.addEventListener('scroll',position,true);
  return()=>{window.removeEventListener('resize',position);window.removeEventListener('scroll',position,true)};
 },[open]);
 useEffect(()=>{if(open)title.current?.focus({preventScroll:true})},[open]);
 useEffect(()=>{
  if(!open)return;
  function outside(event:PointerEvent){if(event.target instanceof Node&&!root.current?.contains(event.target)&&!panel.current?.contains(event.target))closeFromOutside()}
  document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);
 },[open]);
 useEffect(()=>{
  if(!shortcutsEnabled)return;
  function shortcut(event:KeyboardEvent){
   if(event.defaultPrevented||event.repeat||!event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.code!=='Digit4')return;
   if(event.target instanceof HTMLElement&&(event.target.isContentEditable||event.target.closest('input,textarea,select,[role="textbox"],[role="dialog"]')))return;
   event.preventDefault();toggleFromShortcut();
  }
  window.addEventListener('keydown',shortcut);return()=>window.removeEventListener('keydown',shortcut);
 },[shortcutsEnabled]);
 function close(){onClose();requestAnimationFrame(()=>trigger.current?.focus())}
 return <div ref={root} className={styles.root} onKeyDown={event=>{if(open&&event.key==='Escape'){event.preventDefault();event.stopPropagation();close()}}}>
  <div className={styles.controls}>
   <button type="button" className={styles.compass} aria-label="Adjust compass heading" title="Adjust compass heading" aria-expanded={open} aria-controls={open?id:undefined} onClick={onOpenCompass}>
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" style={{transform:`rotate(${heading}deg)`}}><circle cx="12" cy="12" r="10" fill="#414147"/><path d="m12 3 4 9-4-2-4 2Z" fill="#ed8c8c"/><path d="m12 21-4-9 4 2 4-2Z" fill="#f7f7f5"/></svg>
   </button>
   <button ref={trigger} type="button" className={styles.pill} aria-label={`Weather · ${clock} · ${period} · Fair`} aria-expanded={open} aria-controls={open?id:undefined} aria-keyshortcuts="Alt+4" title="Weather and time · Alt+4" onClick={onToggle}>
    <span aria-hidden="true" className={`${styles.orb} ${night?styles.night:''}`}><span/></span>
    <span className={styles.clock}>{clock}</span><span className={styles.period}>{period}</span>
    <span className={styles.condition}><WeatherIcon size={17} aria-hidden="true"/><span>Fair</span></span>
   </button>
  </div>
  {open&&createPortal(<section ref={panel} id={id} style={anchor} role="dialog" aria-modal="false" aria-label="Weather and time" className={styles.panel}>
   <header className={styles.header}><h2 ref={title} tabIndex={-1}>Weather &amp; time</h2><button type="button" aria-label="Close weather" onClick={close}><X size={16}/></button></header>
   <div className={styles.content}>{children}</div>
  </section>,document.body)}
 </div>
}
