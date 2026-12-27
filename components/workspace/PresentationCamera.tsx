import { Camera, X } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Scene3DHandle } from './3DScene'
import { imageSize, normalizeLens, type CameraLens, type FrameShape } from './lib/camera-lens'
import type { CameraView } from './lib/camera'
import { useVisualSettings } from './hooks/useVisualSettings'

type Props = { scene: RefObject<Scene3DHandle | null>; views: CameraView[] }
type Progress = { done: number; total: number }

export function PresentationCamera({ scene, views }: Props) {
    const [open, setOpen] = useState(false)
    const [settings] = useVisualSettings()
    const [lens, setLens] = useState<CameraLens>({})
    const [edge, setEdge] = useState(1920)
    const [shape, setShape] = useState<FrameShape>('current')
    const [transparent, setTransparent] = useState(false)
    const [aspect, setAspect] = useState(1)
    const host = useRef<HTMLDivElement>(null)
    const job = useRef<AbortController | null>(null)
    const [progress, setProgress] = useState<Progress | null>(null)
    const [message, setMessage] = useState('')
    const [original, setOriginal] = useState<ReturnType<Scene3DHandle['getCurrentView']>>(null)
    const [compare, setCompare] = useState<ReturnType<Scene3DHandle['getCurrentView']>>(null)

    useEffect(() => () => job.current?.abort(), [])
    useEffect(() => {
        if (!open || !host.current) return
        const observer = new ResizeObserver(([entry]) => {
            const { width, height } = entry.contentRect
            if (height && width) setAspect(width / height)
        })
        observer.observe(host.current)
        function escape(event: KeyboardEvent) {
            if (event.key !== 'Escape') return
            if (job.current) job.current.abort()
            else setOpen(false)
        }
        window.addEventListener('keydown', escape)
        return () => {
            window.removeEventListener('keydown', escape)
            observer.disconnect()
        }
    }, [open])

    const size = imageSize(edge, shape, aspect)
    const ratio = size.width / size.height
    const adjust = (next: CameraLens) => {
        const lens = normalizeLens(next)
        setLens(lens)
        scene.current?.setLens(lens)
    }
    const load = (view: CameraView) => {
        scene.current?.flyTo(view)
        setLens(normalizeLens(view.lens))
        setMessage('')
    }
    async function save(quick: boolean) {
        if (!scene.current || job.current) return
        const controller = new AbortController()
        job.current = controller
        setMessage('')
        setProgress({ done: 0, total: 1 })
        try {
            const handle = scene.current
            const assets = handle.reviewAssets()
            if (assets.pending || assets.fallbacks.length)
                throw new Error('Wait for scene assets to finish loading or replace unavailable assets.')
            const image = quick ? imageSize(960, 'current', aspect) : size
            const blob = await handle.exportPresentation({
                ...image, settings, transparent, signal: controller.signal,
                onProgress: (done, total) => setProgress({ done, total }),
            })
            const { downloadPNG } = await import('./lib/presentation-export')
            controller.signal.throwIfAborted()
            downloadPNG(blob, 'RoomSketch-' + image.width + 'x' + image.height)
            setMessage('PNG ready · ' + image.width + ' × ' + image.height)
        } catch (error) {
            setMessage(controller.signal.aborted ? 'Export cancelled.' :
                error instanceof Error ? error.message : 'Could not render the image.')
        } finally {
            job.current = null
            setProgress(null)
        }
    }

    if (!open) return <button type="button" title="Lens and PNG export" onClick={() => {
        const current = scene.current?.getCurrentView()
        if (!current) return
        setAspect(scene.current?.pathTracingSource().camera.aspect ?? 1)
        setOriginal(current)
        setLens(normalizeLens(current.lens))
        setCompare(null)
        setMessage('')
        setOpen(true)
    }} className="absolute bottom-4 left-4 z-20 flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs shadow-sm">
        <Camera size={15}/> Camera
    </button>

    return <div ref={host} className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
        {shape !== 'current' && <div aria-hidden="true" className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 border border-white/80"
            style={{ width: Math.min(1, ratio / aspect) * 100 + '%', height: Math.min(1, aspect / ratio) * 100 + '%',
                boxShadow: '0 0 0 100vw rgba(0,0,0,.45)' }}/>}
        {progress && <div className="pointer-events-auto absolute inset-0 bg-neutral-950/10"/>}
        <section aria-label="Camera and export" className="pointer-events-auto absolute bottom-3 left-3 max-h-[calc(100%-24px)] w-72 max-w-[calc(100%-24px)] overflow-auto rounded-xl border border-neutral-200 bg-white p-3 text-xs text-neutral-800 shadow-lg">
            <div className="flex items-center justify-between">
                <strong className="text-sm">Camera and export</strong>
                <button type="button" className="p-2" aria-label="Close camera" onClick={() => { job.current?.abort(); setOpen(false) }}><X size={15}/></button>
            </div>
            <fieldset disabled={!!progress} className="grid gap-3 disabled:opacity-60 [&_button]:rounded-md [&_button]:border [&_button]:px-2 [&_button]:py-1.5 [&_select]:rounded-md [&_select]:border [&_select]:p-1.5">
                {views.length > 0 && <select aria-label="Load saved camera" value="" onChange={event => {
                    const view = views.find(view => view.id === event.target.value)
                    if (view) load(view)
                }}><option value="">Load saved view</option>{views.map(view => <option key={view.id} value={view.id}>{view.label}</option>)}</select>}
                <fieldset disabled={!!compare} className="grid gap-2 disabled:opacity-60">
                    <label className="flex items-center justify-between">Lens
                        <select value={lens.focalMm ?? ''} onChange={event => adjust({...lens, focalMm: Number(event.target.value) || undefined})}>
                            <option value="">Standard · 45°</option>
                            {[14,18,24,28,35,50,70,85,100,120].map(mm => <option key={mm} value={mm}>{mm} mm</option>)}
                        </select>
                    </label>
                    <label><input type="checkbox" checked={!!lens.level} onChange={event => adjust({...lens, level:event.target.checked})}/> Keep verticals straight</label>
                    {lens.level && <label>Vertical shift · {Math.round((lens.shift ?? 0) * 100)}%
                        <input className="w-full" type="range" min="-45" max="45" value={Math.round((lens.shift ?? 0) * 100)} onChange={event => adjust({...lens, shift:Number(event.target.value)/100})}/>
                    </label>}
                    <label><input type="checkbox" checked={!!lens.focusM} onChange={event => adjust({...lens, focusM:event.target.checked ? 2 : undefined})}/> Depth of field for stills</label>
                    {lens.focusM && <label>Focus · {lens.focusM.toFixed(1)} m
                        <input type="range" className="w-full" min=".2" max="50" step=".1" value={lens.focusM} onChange={event => adjust({...lens, focusM:Number(event.target.value)})}/>
                    </label>}
                </fieldset>
                <div className="flex gap-2">
                    <button type="button" onClick={() => {
                        const next = compare ?? original
                        if (!next) return
                        setCompare(compare ? null : scene.current?.getCurrentView() ?? null)
                        load({ id:'restore', label:'Original', ...next })
                    }}>{compare ? 'Return to edit' : 'Compare original'}</button>
                    <button type="button" disabled={!!compare} onClick={() => {
                        if (original) load({id:'reset', label:'Reset', ...original, lens:{}})
                    }}>Reset</button>
                </div>
                <div className="grid grid-cols-2 gap-2 border-t border-neutral-200 pt-3">
                    <select aria-label="PNG dimensions" value={edge} onChange={event => setEdge(Number(event.target.value))}>
                        <option value="1920">HD · 1920</option><option value="2560">2K · 2560</option><option value="3840">4K · 3840</option>
                    </select>
                    <select aria-label="Crop" value={shape} onChange={event => setShape(event.target.value as FrameShape)}>
                        <option value="current">Current</option><option value="landscape">16:9</option><option value="portrait">9:16</option><option value="square">Square</option>
                    </select>
                </div>
                <label><input type="checkbox" checked={transparent} onChange={event => setTransparent(event.target.checked)}/> Transparent background</label>
                <p className="text-neutral-500">Standard renderer · {size.width} × {size.height} · {Math.ceil(size.width * size.height * 4 / 1048576)} MiB raw</p>
                <div className="flex gap-2">
                    <button type="button" onClick={() => void save(true)}>Quick PNG · 960</button>
                    <button type="button" disabled={size.width * size.height > 9000000} className="flex-1 bg-neutral-900 text-white" onClick={() => void save(false)}>Export PNG</button>
                </div>
                {size.width * size.height > 9000000 && <p>Choose a smaller resolution or a wider crop.</p>}
            </fieldset>
            {progress && <div className="mt-3 flex items-center gap-2">
                <progress className="min-w-0 flex-1" aria-label="Tiles completed" max={progress.total} value={progress.done}/>
                <span>{progress.done}/{progress.total}</span>
                <button type="button" onClick={() => job.current?.abort()}>Cancel</button>
            </div>}
            {message && <p className="mt-2" role="status">{message}</p>}
        </section>
    </div>
}
