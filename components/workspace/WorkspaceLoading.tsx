'use client'

import { motion, useReducedMotion } from 'motion/react'

export function WorkspaceLoading({ label = 'Preparing 3D preview…' }: { label?: string }) {
    const reduced = useReducedMotion()
    return <motion.div exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : .22 }} role="status" aria-live="polite" className="pointer-events-none absolute inset-0 z-[1000] grid place-items-center bg-neutral-50/90">
        <div className="w-[min(380px,80%)]">
            <div aria-hidden="true" className="ra-skeleton aspect-[4/3] rounded-2xl border border-neutral-200" />
            <div aria-hidden="true" className="mt-3 flex gap-2"><div className="ra-skeleton h-8 flex-1" /><div className="ra-skeleton h-8 w-1/3" /></div>
            <p className="mt-3 text-center text-sm text-neutral-600">{label}</p>
        </div>
    </motion.div>
}
