'use client'

import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import type { GPUFrame } from './WebGPUReview'
import type { Scene3DHandle } from './3DScene'
import { useSceneQuality } from './hooks/useSceneQuality'
import { useVisualSettings } from './hooks/useVisualSettings'

export function WebGPUReviewPanel({ source, onClose, frame, restorePreview, floor }: {
    floor: import('./lib/room-probe').ProbeFloor
    source: ReturnType<Scene3DHandle['pathTracingSource']>
    onClose: () => void
    restorePreview: () => void
    frame: MutableRefObject<GPUFrame | null>
}) {
    const canvas = useRef<HTMLCanvasElement>(null)
    const activeFloor = useRef(floor)
    useEffect(() => { activeFloor.current = floor }, [floor])
    const [attempt, retry] = useState(0)
    const [status, setStatus] = useState('Preparing WebGPU…')
    const [settings, update] = useVisualSettings()
    const [quality] = useSceneQuality()
    const initial = useRef({settings, quality})
    const reportFailure = useRef<((reason: Error) => void) | null>(null)
    useEffect(() => { initial.current = {settings, quality} }, [settings, quality])
    const ready = status === 'WebGPU'

    useEffect(() => {
        const target = canvas.current
        if (!target) return
        let closed = false
        let failed = false
        let dispose: (() => void) | undefined
        function release() {
            const cleanup = dispose
            dispose = undefined
            cleanup?.()
        }
        function fail(reason?: unknown) {
            if (closed || failed) return
            failed = true
            frame.current = null
            // Let the current render unwind, then free the failed renderer before
            // the WebGL fallback allocates its next full-size frame.
            queueMicrotask(release)
            restorePreview()
            setStatus(reason instanceof Error ? reason.message : 'WebGPU device lost')
        }
        reportFailure.current = fail
        void import('./WebGPUReview').then(async ({ drawWebGPUReview }) => {
            if (closed) return
            const gpu = await drawWebGPUReview(target, source, fail, restorePreview, () => activeFloor.current)
            if (closed || failed) return gpu.dispose()
            dispose = gpu.dispose
            gpu.render(initial.current.settings, false, false, initial.current.quality)
            if (failed) return
            frame.current = (...args) => {
                try { gpu.render(...args) } catch (error) { fail(error) }
            }
            restorePreview()
            setStatus('WebGPU')
        }).catch(fail)
        return () => {
            closed = true
            reportFailure.current = null
            frame.current = null
            restorePreview()
            release()
        }
    }, [source, attempt, frame, restorePreview])

    function save() {
        const fail = reportFailure.current
        frame.current?.(settings, true, false, quality)
        if (!frame.current) return
        canvas.current?.toBlob(blob => {
            if (!blob) {
                fail?.(new Error('Could not save PNG'))
                return
            }
            const link = document.createElement('a')
            link.href = URL.createObjectURL(blob)
            link.download = 'roomsketch-webgpu.png'
            link.click()
            setTimeout(() => URL.revokeObjectURL(link.href), 1000)
        })
        frame.current?.(settings, false, false, quality)
    }
    return <section aria-label="WebGPU editor" className="pointer-events-none absolute inset-0">
        <canvas className="absolute inset-0 size-full" style={{opacity: ready ? 1 : 0}} key={attempt} ref={canvas} />
        <div className="pointer-events-auto absolute top-3 left-1/2 -translate-x-1/2 z-30 flex w-max max-w-[85%] flex-wrap items-center gap-3 rounded-lg border bg-white px-3 py-2 text-xs">
            <span role="status">{status}</span>
            {ready && <label><input type="checkbox" checked={settings.ao} onChange={event=>update({ao:event.target.checked})}/> Ambient occlusion</label>}
            {ready && <button type="button" onClick={save}>Save PNG</button>}
            {!ready && !status.startsWith('Preparing') && <button type="button" onClick={() => {
                setStatus('Preparing WebGPU…')
                retry(value => value + 1)
            }}>Retry WebGPU</button>}
            <button type="button" onClick={onClose}>Use WebGL</button>
        </div>
    </section>
}
