'use client';
import {Box, Columns2, Square} from 'lucide-react';
export type WorkspaceView = '3d' | '2d' | 'split';
const views = [{value:'3d',label:'3D',icon:Box},{value:'2d',label:'2D',icon:Square},{value:'split',label:'Split',icon:Columns2}] as const;
export function WorkspaceViewTabs({value,onChange,unavailable3D=false}:{value:WorkspaceView;onChange:(value:WorkspaceView)=>void;unavailable3D?:boolean}) {
 return <div role="tablist" aria-label="Workspace view" className="inline-flex shrink-0 gap-0.5 rounded-xl border border-neutral-300 bg-white p-1 text-neutral-800 shadow-sm"
  onKeyDown={event=>{
   const keys=['ArrowLeft','ArrowRight','Home','End'];if(!keys.includes(event.key))return;
   event.preventDefault();
   const available=views.filter(view=>!unavailable3D||view.value==='2d');
   const current=available.findIndex(view=>view.value===value);
   const index=event.key==='Home'?0:event.key==='End'?available.length-1:(current+(event.key==='ArrowRight'?1:-1)+available.length)%available.length;
   onChange(available[index].value);
   event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')[index]?.focus();
  }}>
  {views.map(({value:mode,label,icon:Icon})=><button key={mode} type="button" role="tab" aria-selected={value===mode}
   tabIndex={value===mode?0:-1} disabled={unavailable3D&&mode!=='2d'} onClick={()=>onChange(mode)}
   className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2 text-xs sm:px-3 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-40 ${value===mode?'bg-neutral-900 text-white':'hover:bg-neutral-100'}`}>
   <Icon size={14} aria-hidden="true"/>{label}
  </button>)}
 </div>;
}
