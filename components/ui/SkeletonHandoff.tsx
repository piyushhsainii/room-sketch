'use client'

import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { ReactNode } from 'react'

export function SkeletonHandoff({ loading, label, children, className }: {
    loading: boolean
    label: string
    children: ReactNode
    className?: string
}) {
    const reduced = useReducedMotion()
    return <div className="relative empty:hidden">
        <AnimatePresence mode="popLayout">
            {loading && <motion.div key="loading" role="status" aria-label={label}
                className={`pointer-events-none z-10 ${className ?? ''}`}
                exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : .22 }}>
                {children}
            </motion.div>}
        </AnimatePresence>
    </div>
}
