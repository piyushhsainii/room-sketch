import { useCallback, useEffect, useRef, useState, useTransition } from 'react'

/** Paint feedback before starting scene work. Ignore repeated clicks while queued. */
export function useWorkspaceTransition() {
    const [label, setLabel] = useState<string | null>(null)
    const [pending, startTransition] = useTransition()
    const queued = useRef(false)
    const frames = useRef<number[]>([])
    useEffect(() => () => frames.current.forEach(cancelAnimationFrame), [])
    const run = useCallback((message: string, update: () => void) => {
        if (queued.current) return
        queued.current = true
        setLabel(message)
        frames.current = [requestAnimationFrame(() => {
            frames.current.push(requestAnimationFrame(() => {
                startTransition(() => { update(); setLabel(null) })
                queued.current = false
            }))
        })]
    }, [])
    return { run, loading: label !== null || pending, label: label ?? 'Updating workspace…' }
}
