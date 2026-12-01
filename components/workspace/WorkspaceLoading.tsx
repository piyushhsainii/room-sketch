'use client'

import { LoaderCircle } from 'lucide-react'

export function WorkspaceLoading({ label = 'Preparing 3D preview…' }: { label?: string }) {
    return <div role="status" aria-live="polite" className="absolute inset-0 z-[1000] grid place-items-center bg-white/85">
        <div className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-5 py-4 text-sm font-medium text-neutral-800 shadow-sm">
            <LoaderCircle size={18} className="motion-safe:animate-spin" aria-hidden="true" />{label}
        </div>
    </div>
}
