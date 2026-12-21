'use client';

import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { draw2D } from '@/components/workspace/2dDraw';
import { computeDerivedFloorData } from '@/components/workspace/computeDerivedFloorData';
import { PX_PER_M, type FloorPlanState } from '@/components/workspace/lib/constants';
import { getFloorContentBounds, labelForHover } from '@/lib/helpers';
import { drawingSteps, tracePoints, visiblePlan, type Point } from '@/lib/live-agent/drawing';

type Camera = Point & { zoom: number };
type Controls = { fit(): void; zoom(factor: number): void; skip(): void; pan(x:number,y:number): void; follow(value:boolean): void };

export function LiveDrawing({fp, order, following, pause, saved = false, editorCanvas: canvas, onComplete}: {
  editorCanvas: RefObject<HTMLCanvasElement | null>; onComplete?: () => void;
  fp: FloorPlanState; order: string[]; following: boolean; pause(): void; saved?: boolean;
}) {
  const complete = useRef(onComplete);
  useLayoutEffect(() => { complete.current = onComplete; },[onComplete]);
  const pointer = useRef<HTMLDivElement>(null);
  const controls = useRef<Controls | null>(null);
  const camera = useRef<Camera | null>(null);
  const drag = useRef<number | null>(null);
  const painted = useRef(new Map<string,string>());
  const [caption,setCaption] = useState('');
  const [generation,restart] = useState(0);
  const follow = useRef(following);
  useLayoutEffect(() => { follow.current = following; controls.current?.follow(following); },[following]);
  useLayoutEffect(() => { painted.current.clear(); },[generation]);

  useLayoutEffect(() => {
    const el = canvas.current!, cursor = pointer.current!, ctx = el.getContext('2d')!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const steps = drawingSteps(fp,order);
    const signatures = new Map(steps.map(s => [s.id,s.signature]));
    const done = painted.current;
    for (const id of done.keys()) if (!signatures.has(id)) done.delete(id);
    const queue = steps.filter(s => done.get(s.id) !== s.signature);
    const pending = new Set(queue.map(s => s.id));
    let visible = visiblePlan(fp,pending);
    let derived = computeDerivedFloorData(visible);
    const bounds = getFloorContentBounds(fp) ?? {minX:0,maxX:5,minZ:0,maxZ:5};
    const center = {x:(bounds.maxX+bounds.minX)/2,z:(bounds.maxZ+bounds.minZ)/2};
    const view = camera.current ?? {...center,zoom:1};
    let fit = {...view}, target = {...view};
    let index = 0, start = 0, frame = 0, previous = 0;
    let last: Point | undefined;
    let finished = false;
    const pace = Math.min(1, 18000 / Math.max(1,queue.reduce((n,s)=>n+(s.points.length>1?850:430),0)));
    function schedule() { if (!frame) frame = requestAnimationFrame(paint); }
    function updatePlan() {
      visible = visiblePlan(fp,pending);
      derived = computeDerivedFloorData(visible);
    }
    function skip() {
      index = queue.length;
      pending.clear();
      for (const [id,signature] of signatures) done.set(id,signature);
      updatePlan();
      schedule();
    }
    function resize() {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      el.setAttribute('width',String(w));
      el.setAttribute('height',String(h));
      fit = {...center,zoom:Math.min(w/(bounds.maxX-bounds.minX+2),h/(bounds.maxZ-bounds.minZ+2))/PX_PER_M};
      if (!camera.current) { Object.assign(view,fit); camera.current = view; }
      if (follow.current) target = fit;
      schedule();
    }
    controls.current = {
      skip, fit() { target = fit; schedule(); },
      zoom(factor) { target = {...view,zoom:Math.min(20,Math.max(.04,view.zoom*factor))}; schedule(); },
      pan(x,y) { view.x-=x/(view.zoom*PX_PER_M); view.z-=y/(view.zoom*PX_PER_M); target={...view}; schedule(); },
      follow(value) { if (value) target = fit; schedule(); },
    };
    function paint(now:number) {
      frame = 0;
      const dt = Math.min(60,now-previous);
      previous = now;
      const step = queue[index];
      const wall = step && step.points.length>1;
      if (!start && step) {
        start = now;
        const label = labelForHover(step.id,fp) || step.label;
        setCaption((saved ? 'Saved plan replay' : 'Draft playback')+' · '+(index+1)+'/'+queue.length+' · '+label);
        const [name,color] = step.layer === 'lights' ? ['Lighting','#b45309']
          : ['furniture','wallDecor','outdoorObjects'].includes(step.layer) ? ['Interiors','#08786e'] : ['Architect','#6945cc'];
        cursor.style.color = color;
        cursor.querySelector('span')!.textContent = name;
      }
      const progress = step ? Math.min(1,(now-start)/((wall?850:430)*pace)) : 1;
      const path = step ? tracePoints(step.points,progress) : [];
      const tip = path.at(-1);
      if (follow.current) {
        target = fit;
        if (tip && !wall) {
          const room = fp.rooms.find(r => tip.x>=r.x && tip.x<=r.x+r.width && tip.z>=r.z && tip.z<=r.z+r.depth);
          const zoom = Math.min(fit.zoom*2.2,Math.min(el.width,el.height)/(5*PX_PER_M));
          if (zoom>fit.zoom) target = {x:room ? .65*tip.x+.35*(room.x+room.width/2) : tip.x,
            z:room ? .65*tip.z+.35*(room.z+room.depth/2) : tip.z,zoom};
        }
      }
      const ease = reduced ? 1 : 1-Math.exp(-dt/165);
      let moving = false;
      for (const key of ['x','z','zoom'] as const) {
        view[key]+=(target[key]-view[key])*ease;
        moving ||= Math.abs(target[key]-view[key])>.0005;
      }
      const scale = PX_PER_M*view.zoom;
      const pan = {x:el.width/2-view.x*scale,y:el.height/2-view.z*scale};
      ctx.clearRect(0,0,el.width,el.height);
      ctx.save();
      draw2D(ctx,visible,'select',null,[],null,null,[],view.zoom,pan,null,null,new Set(),
        derived.closedPolygons,derived.openingsByRoom,derived.openingsBySegment,derived.shapesIndex,null,
        derived.nodesById,derived.roomsById,true,true,'clean');
      ctx.restore();
      cursor.hidden = !tip;
      if (step && tip) {
        const t = wall ? 1 : Math.min(progress*2,1);
        const x = pan.x+scale*(tip.x*t+(last?.x ?? tip.x)*(1-t));
        const y = pan.y+scale*(tip.z*t+(last?.z ?? tip.z)*(1-t));
        cursor.style.transform = 'translate('+x+'px,'+y+'px)';
        ctx.beginPath();
        if (wall) for (const p of path) ctx.lineTo(pan.x+p.x*scale,pan.y+p.z*scale);
        else ctx.arc(x,y,6+progress*14,0,2*Math.PI);
        ctx.strokeStyle=cursor.style.color;
        ctx.lineWidth=wall ? Math.max(2,.12*scale) : 2;
        ctx.stroke();
        if (progress>=1) {
          last=tip;
          done.set(step.id,step.signature);
          pending.delete(step.id);
          index++; start=0;
          updatePlan();
        }
      } else {
        setCaption('');
        if (!finished) { finished = true; complete.current?.(); }
      }
      if (step || moving) schedule();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    if (reduced || queue.length>500) skip();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); controls.current=null; };
  },[canvas,fp,order,generation,saved]);

  return <div className="absolute inset-0 z-30 touch-none overflow-hidden">
    <div className="absolute inset-0 size-full cursor-grab active:cursor-grabbing"
      onWheel={event=>{pause();controls.current?.zoom(event.deltaY<0?1.15:1/1.15);}}
      onPointerDown={event=>{pause();drag.current=event.pointerId;event.currentTarget.setPointerCapture(event.pointerId);}}
      onPointerMove={event=>{if(drag.current===event.pointerId)controls.current?.pan(event.movementX,event.movementY);}}
      onLostPointerCapture={()=>{drag.current=null;}} />
    <div ref={pointer} hidden className="pointer-events-none absolute left-0 top-0 drop-shadow-md">
      <svg width="21" height="24" viewBox="0 0 21 24"><path d="M1 1L19 14L10 15L6 22Z" stroke="white" strokeWidth="1.5" fill="currentColor"/></svg>
      <span className="absolute left-4 top-4 rounded-md bg-current px-2 py-1 text-xs font-semibold" style={{backgroundColor:'currentColor',WebkitTextFillColor:'white'}}/>
    </div>
    {caption && <div className="pointer-events-none absolute left-4 top-16 rounded-lg bg-[#192822] px-3 py-2 text-xs text-white">{caption}</div>}
    <div className="absolute bottom-5 right-4 flex gap-4 rounded-xl border border-black/10 bg-white px-4 py-2 text-sm shadow-sm">
      {caption ? <button onClick={()=>controls.current?.skip()}>Skip animation</button> : <button onClick={()=>restart(n=>n+1)}>Replay</button>}
      <button aria-label="Zoom out" onClick={()=>{pause();controls.current?.zoom(1/1.25);}}>−</button>
      <button aria-label="Zoom in" onClick={()=>{pause();controls.current?.zoom(1.25);}}>+</button>
      <button onClick={()=>{pause();controls.current?.fit();}}>Fit plan</button>
    </div>
  </div>;
}
