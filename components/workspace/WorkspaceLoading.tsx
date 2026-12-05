'use client'

import { LoaderCircle } from 'lucide-react'

export function WorkspaceLoading({ label = 'Preparing 3D preview…',progress }: { label?: string;progress?:number }) {
    return <div role="status" aria-live="polite" className="pointer-events-none absolute inset-0 z-[1000] grid place-items-center bg-white/85">
        <div className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-5 py-4 text-sm font-medium text-neutral-800 shadow-sm">
            <LoaderCircle size={18} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" /><div>{label}{progress!==undefined&&<div role="progressbar" aria-label="Preparing scene" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress*100)} className="mt-2 h-1 overflow-hidden rounded bg-neutral-100"><div className="h-full bg-neutral-800 transition-[width]" style={{width:`${Math.min(100,Math.max(0,progress*100))}%`}}/></div>}</div>
        </div>
    </div>
}
