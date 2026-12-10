import { coalesceWorkspaceUpdate } from '../lib/workspace-transition-queue'
import { useCallback, useEffect, useRef, useState, useTransition } from 'react'

/** Paint feedback before starting scene work. Apply queued changes together so independent controls are not dropped. */
export function useWorkspaceTransition() {
    const [label, setLabel] = useState<string | null>(null)
    const [pending, startTransition] = useTransition()
    const queued = useRef(false)
    const updates = useRef<{key?:string;apply:()=>void}[]>([])
    const frames = useRef<number[]>([])
    useEffect(() => () => { frames.current.forEach(cancelAnimationFrame); updates.current=[]; queued.current=false }, [])
    const run = useCallback((message: string, update: () => void, key?: string) => {
        updates.current = coalesceWorkspaceUpdate(updates.current, {key,apply:update})
        setLabel(message)
        if (queued.current) return
        queued.current = true
        frames.current = [requestAnimationFrame(() => {
            frames.current.push(requestAnimationFrame(() => {
                const committed=updates.current; updates.current=[]
                startTransition(() => { committed.forEach(update=>update.apply()); setLabel(null) })
                queued.current = false
            }))
        })]
    }, [])
    return { run, loading: label !== null || pending, label: label ?? 'Updating workspace…' }
}
