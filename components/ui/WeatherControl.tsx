"use client";
import { VelocityRange } from "@/components/ui/VelocityRange"
import {useEffect,useEffectEvent,useId,useLayoutEffect,useRef,useState,type PointerEvent} from 'react';
import {createPortal} from 'react-dom';
import {Cloud,CloudRain,CloudSnow,CloudSun,MoonStar,RotateCcw,X} from 'lucide-react';
import type {SceneConfig,SceneWeather} from '../workspace/lib/scene-config';
import {DAY_PRESETS,WEATHER_CHOICES,directSunPatch,normalizeHeading,normalizeSceneTime,parseSceneTime,sceneDayPeriod,sceneTimeLabel,sceneWeather} from '../workspace/lib/scene-weather';
import styles from './WeatherControl.module.css';
type Menu='time'|'period'|'weather';
const icons={fair:CloudSun,cloudy:Cloud,rain:CloudRain,snow:CloudSnow};
export function WeatherControl({config,onChange,onInteract,shortcutsEnabled=true}:{config:SceneConfig;onChange:(patch:Partial<SceneConfig>)=>void;onInteract?:()=>void;shortcutsEnabled?:boolean}){
 const root=useRef<HTMLDivElement>(null),panel=useRef<HTMLElement>(null),clockButton=useRef<HTMLButtonElement>(null),lastTrigger=useRef<HTMLButtonElement|null>(null),timeInput=useRef<HTMLInputElement>(null),title=useRef<HTMLHeadingElement>(null);
 const [menu,setMenu]=useState<Menu|null>(null),[anchor,setAnchor]=useState({left:12,bottom:64,maxHeight:600});
 const [draft,setDraft]=useState<{base:SceneConfig;patch:Partial<SceneConfig>}|null>(null),[dragging,setDragging]=useState(false);
 const queued=useRef<Partial<SceneConfig>>({}),timer=useRef<ReturnType<typeof setTimeout>|null>(null),dragCleanup=useRef<(()=>void)|null>(null);
 const acknowledged=draft&&Object.entries(draft.patch).every(([key,value])=>Object.is(config[key as keyof SceneConfig],value));
 if(acknowledged)setDraft(null);
 const displayed=draft&&!acknowledged?{...config,...draft.patch}:config;
 const time=normalizeSceneTime(displayed.sunTimeOfDay??12),heading=normalizeHeading(displayed.sunCompassHeading??180),weather=sceneWeather(displayed.weather);
 const clock=sceneTimeLabel(time),period=sceneDayPeriod(time),night=period==='Night',Icon=weather==='fair'&&night?MoonStar:icons[weather];
 const weatherLabel=WEATHER_CHOICES.find(choice=>choice.value===weather)!.label,id=useId();
 const commit=useRef(onChange);
 useLayoutEffect(()=>{commit.current=onChange},[onChange]);
 function flush(){if(timer.current!==null)clearTimeout(timer.current);timer.current=null;const patch=queued.current;queued.current={};if(Object.keys(patch).length)commit.current(directSunPatch(patch))}
 function change(patch:Partial<SceneConfig>,immediate=false){
  queued.current={...queued.current,...patch};const next=directSunPatch(queued.current);
  setDraft(current=>({base:config,patch:{...(current?.base===config?current.patch:{}),...next}}));
  if(immediate)flush();else if(timer.current===null)timer.current=setTimeout(flush,80);
 }
 useEffect(()=>()=>{if(timer.current!==null)clearTimeout(timer.current);dragCleanup.current?.()},[]);
 function open(value:Menu,trigger:HTMLButtonElement|null){onInteract?.();lastTrigger.current=trigger;setMenu(current=>current===value?null:value)}
 function close(){setMenu(null);requestAnimationFrame(()=>lastTrigger.current?.focus())}
 const shortcut=useEffectEvent(()=>open('time',clockButton.current));
 useEffect(()=>{
  if(!shortcutsEnabled)return;
  function key(event:KeyboardEvent){if(event.defaultPrevented||event.repeat||!event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.code!=='Digit4')return;if(event.target instanceof HTMLElement&&(event.target.isContentEditable||event.target.closest('input,textarea,select,[role="textbox"],[role="dialog"]')))return;event.preventDefault();shortcut()}
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 },[shortcutsEnabled]);
 useLayoutEffect(()=>{
  if(!menu)return;
  function position(){const rect=root.current?.getBoundingClientRect();if(!rect)return;const width=Math.min(320,innerWidth-24),bottom=Math.max(12,Math.min(innerHeight-150,innerHeight-rect.top+12));setAnchor({left:Math.max(12,Math.min(rect.right-width,innerWidth-width-12)),bottom,maxHeight:Math.min(500,innerHeight-bottom-12)})}
  position();window.addEventListener('resize',position);window.addEventListener('scroll',position,true);return()=>{window.removeEventListener('resize',position);window.removeEventListener('scroll',position,true)};
 },[menu]);
 useEffect(()=>{if(menu==='time')timeInput.current?.focus({preventScroll:true});else if(menu)title.current?.focus({preventScroll:true})},[menu]);
 useEffect(()=>{
  if(!menu)return;
  function outside(event:globalThis.PointerEvent){if(event.target instanceof Node&&!root.current?.contains(event.target)&&!panel.current?.contains(event.target))setMenu(null)}
  document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);
 },[menu]);
 function pointerAngle(event:PointerEvent<HTMLButtonElement>){const rect=event.currentTarget.getBoundingClientRect();return Math.atan2(event.clientX-rect.left-rect.width/2,-(event.clientY-rect.top-rect.height/2))*180/Math.PI}
 function startDrag(event:PointerEvent<HTMLButtonElement>){
  if(event.button!==0)return;event.preventDefault();event.stopPropagation();onInteract?.();setMenu(null);dragCleanup.current?.();
  const button=event.currentTarget,rect=button.getBoundingClientRect(),cx=rect.left+rect.width/2,cy=rect.top+rect.height/2,start=pointerAngle(event),initial=heading,pointerId=event.pointerId;
  button.focus();setDragging(true);button.setPointerCapture(pointerId);
  let previousAngle=start,previousTime=event.timeStamp;
  function move(event:globalThis.PointerEvent){if(event.pointerId!==pointerId)return;event.preventDefault();const angle=Math.atan2(event.clientX-cx,-(event.clientY-cy))*180/Math.PI;const delta=((angle-previousAngle+540)%360)-180,velocity=delta/Math.max(8,event.timeStamp-previousTime);button.style.setProperty("--compass-tilt",`${Math.max(-14,Math.min(14,velocity*10))}deg`);previousAngle=angle;previousTime=event.timeStamp;change({sunCompassHeading:normalizeHeading(Math.round(initial+angle-start))})}
  function cleanup(){button.style.setProperty("--compass-tilt","0deg");window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',finish,true);window.removeEventListener('pointercancel',finish,true);window.removeEventListener('blur',finish);if(button.hasPointerCapture(pointerId))button.releasePointerCapture(pointerId);dragCleanup.current=null}
  function finish(event:Event){if('pointerId' in event&&event.pointerId!==pointerId)return;cleanup();setDragging(false);flush()}
  dragCleanup.current=cleanup;window.addEventListener('pointermove',move,{capture:true,passive:false});window.addEventListener('pointerup',finish,true);window.addEventListener('pointercancel',finish,true);window.addEventListener('blur',finish);
 }
 const selectTime=(value:number)=>{change({sunTimeOfDay:value},true);close()};
 const selectWeather=(value:SceneWeather)=>{change({weather:value},true);close()};
 return <div ref={root} className={styles.root} data-weather={weather} data-scene-time={clock} onKeyDown={event=>{if(event.key==='Escape'&&menu){event.preventDefault();event.stopPropagation();close()}}}>
  <div className={styles.controls}>
   <button type="button" role="slider" className={styles.compass} aria-label="Sunlight direction" aria-valuemin={0} aria-valuemax={359} aria-valuenow={Math.round(heading)%360} aria-valuetext={`${Math.round(heading)} degrees`} title="Drag to rotate sunlight · Arrow keys adjust · Double-click resets north" data-dragging={dragging}
    onPointerDown={startDrag} onDoubleClick={()=>change({sunCompassHeading:0},true)}
    onKeyDown={event=>{const step=event.shiftKey?15:1;const value=event.key==='Home'?0:event.key==='End'?359:event.key==='ArrowRight'||event.key==='ArrowUp'?heading+step:event.key==='ArrowLeft'||event.key==='ArrowDown'?heading-step:event.key==='Enter'||event.key===' '?heading+15:undefined;if(value!==undefined){event.preventDefault();event.stopPropagation();onInteract?.();change({sunCompassHeading:normalizeHeading(value)},true)}}}>
    <svg className="velocity-compass-needle" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" style={{transform:`rotate(${heading}deg)`}}><circle cx="12" cy="12" r="10" fill="#414147"/><path d="m12 3 4 9-4-2-4 2Z" fill="#ed8c8c"/><path d="m12 21-4-9 4 2 4-2Z" fill="#f7f7f5"/></svg><span className={styles.heading}>{Math.round(heading)}°</span>
   </button>
   <div className={styles.pill} role="group" aria-label="Sunlight and weather">
    <span aria-hidden="true" className={`${styles.orb} ${night?styles.night:''}`}><span/></span>
    <button ref={clockButton} type="button" className={styles.clock} aria-label={`Scene time ${clock}`} title="Change time and sunlight temperature · Alt+4" aria-expanded={menu==='time'} aria-controls={menu==='time'?id:undefined} aria-keyshortcuts="Alt+4" onClick={event=>open('time',event.currentTarget)}>{clock}</button>
    <button type="button" className={styles.period} aria-label={`Time of day: ${period}`} title="Choose midday, late day or another time" aria-expanded={menu==='period'} aria-controls={menu==='period'?id:undefined} onClick={event=>open('period',event.currentTarget)}>{period}</button>
    <button type="button" className={styles.condition} aria-label={`Weather: ${weatherLabel}`} aria-expanded={menu==='weather'} aria-controls={menu==='weather'?id:undefined} onClick={event=>open('weather',event.currentTarget)}><Icon size={17} aria-hidden="true"/><span>{weatherLabel}</span></button>
   </div>
  </div>
  {menu&&createPortal(<section ref={panel} id={id} style={anchor} role="dialog" aria-modal="false" aria-label={menu==='time'?'Sunlight settings':menu==='period'?'Time of day presets':'Weather presets'} className={`${styles.panel} menu-origin-enter origin-bottom-right`}>
   <header className={styles.header}><h2 ref={title} tabIndex={-1}>{menu==='time'?'Sunlight':menu==='period'?'Time of day':'Weather'}</h2><button type="button" aria-label="Close sunlight controls" onClick={close}><X size={16}/></button></header>
   <div className={styles.content} onPointerUpCapture={flush} onKeyUpCapture={flush}>
    {menu==='time'?<>
     <label className={styles.field}><span>Time</span><input ref={timeInput} type="time" step={60} aria-label="Scene time" value={clock} onChange={event=>{const value=parseSceneTime(event.target.value);if(value!==null)change({sunTimeOfDay:value})}}/></label>
     <VelocityRange className={styles.range} type="range" aria-label="Time of day" min={0} max={23.9833333333} step={1/60} value={time} onChange={event=>change({sunTimeOfDay:Number(event.target.value)})}/>
     <div className={styles.scale}><span>00:00</span><span>12:00</span><span>24:00</span></div>
     <div className={styles.temperature}><div className={styles.field}><span>Sunlight temperature</span><strong>{displayed.sunTemperatureK===undefined?'Auto':`${Math.round(displayed.sunTemperatureK)} K`}</strong></div>
      <VelocityRange className={styles.range} type="range" aria-label="Sunlight temperature in Kelvin" min={2000} max={10000} step={100} value={displayed.sunTemperatureK??6500} onChange={event=>change({sunTemperatureK:Number(event.target.value)})}/>
      <div className={styles.scale}><span>Warm</span><span>Cool</span></div>
      <button type="button" className={styles.auto} aria-pressed={displayed.sunTemperatureK===undefined} onClick={()=>change({sunTemperatureK:undefined},true)}><RotateCcw size={12} aria-hidden="true"/>Auto from time of day</button>
     </div>
    </>:menu==='period'?<div className={styles.options} role="group" aria-label="Time presets">{DAY_PRESETS.map(preset=><button type="button" key={preset.label} aria-pressed={period===preset.label} onClick={()=>selectTime(preset.time)}><span>{preset.label}</span><span>{sceneTimeLabel(preset.time)}</span></button>)}</div>
    :<div className={styles.options} role="group" aria-label="Scene weather">{WEATHER_CHOICES.map(choice=>{const ChoiceIcon=icons[choice.value];return <button type="button" key={choice.value} aria-pressed={weather===choice.value} onClick={()=>selectWeather(choice.value)}><span><ChoiceIcon size={16} aria-hidden="true"/>{choice.label}</span></button>})}</div>}
   </div>
  </section>,document.body)}
 </div>;
}
