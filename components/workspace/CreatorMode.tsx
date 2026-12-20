'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import { Clapperboard, X } from 'lucide-react'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { PerspectiveCamera } from 'three'
import { uid } from '@/lib/helpers'
import { menuButton } from '../ui/editor-menu-theme'
import type { Scene3DHandle } from './3DScene'
import type { CameraView } from './lib/camera'
import { creatorPose, type Pose } from './lib/creator-path'

type Props = {
    scene: RefObject<Scene3DHandle | null>
    views: CameraView[]
    onChange: (views: CameraView[]) => void
    disabled: boolean
}

function download(blob: Blob, extension: string) {
    const anchor = document.createElement('a')
    anchor.href = URL.createObjectURL(blob)
    anchor.download = 'roomsketch-' + Date.now() + '.' + extension
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(anchor.href), 30000)
}

export function CreatorMode(props: Props) {
    const [open, setOpen] = useState(false)
    return <>
        <button type="button" disabled={props.disabled} className={menuButton + ' gap-1.5 px-2.5 text-neutral-700 hover:bg-neutral-100 disabled:opacity-40'}
            title={props.disabled ? 'Open a standard 3D preview and exit selection to use Creator Mode' : 'Creator Mode'}
            aria-label="Creator Mode" onClick={() => setOpen(true)}>
            <Clapperboard size={16} /><span className="hidden lg:inline">Creator</span>
        </button>
        {open && !props.disabled && <Studio {...props} exit={() => setOpen(false)} />}
    </>
}

const button = 'rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/20 disabled:opacity-40'

function Studio({ scene, views, onChange, exit }: Props & { exit: () => void }) {
    const dialog = useRef<HTMLDialogElement>(null)
    const output = useRef<HTMLCanvasElement>(null)
    const rig = useRef<OrbitControls | null>(null)
    const stop = useRef<(() => void) | null>(null)
    const [portrait, setPortrait] = useState(true)
    const [seconds, setSeconds] = useState(3)
    const [busy, setBusy] = useState('')
    const [message, setMessage] = useState('')
    const [ready, setReady] = useState(false)
    const canRecord = typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream

    useEffect(() => {
        const modal = dialog.current!
        modal.showModal()
        const canvas = output.current!
        const original = scene.current
        let frame = 0
        let dirty = true
        const refresh = () => { dirty = true }
        const draw = () => {
            const source = scene.current
            try {
                if (source && !rig.current) {
                    const view = source.getCurrentView()
                    if (view) {
                        const camera = source.pathTracingSource().camera.clone()
                        const controls = new OrbitControls(camera, canvas)
                        controls.target.fromArray(view.target)
                        controls.update()
                        controls.addEventListener('change', refresh)
                        rig.current = controls
                    }
                }
                if (!stop.current && dirty && source && rig.current && source.drawCreatorFrame(rig.current.object as PerspectiveCamera, canvas)) {
                    dirty = source.reviewAssets().pending > 0
                    setReady(!dirty)
                }
                frame = requestAnimationFrame(draw)
            } catch {
                setReady(false)
                setMessage('Could not draw the scene. Close Creator and retry after the preview loads.')
            }
        }
        const observer = new ResizeObserver(refresh)
        observer.observe(canvas)
        const dimensions = new MutationObserver(refresh)
        dimensions.observe(canvas, { attributes: true, attributeFilter: ['width', 'height'] })
        draw()
        return () => {
            cancelAnimationFrame(frame)
            stop.current?.()
            rig.current?.removeEventListener('change', refresh)
            rig.current?.dispose()
            rig.current = null
            dimensions.disconnect()
            original?.restorePreview()
            modal.close()
        }
    }, [scene])

    function go(view: Pose) {
        const controls = rig.current!
        controls.object.position.fromArray(view.position)
        controls.target.fromArray(view.target)
        controls.update()
    }

    function play(record: boolean) {
        const controls = rig.current!
        const canvas = output.current!
        let stream: MediaStream | undefined
        let recorder: MediaRecorder | undefined
        let complete = false
        let frame = 0
        const finish = () => {
            cancelAnimationFrame(frame)
            if (recorder?.state === 'recording') recorder.stop()
            stream?.getTracks().forEach(track => track.stop())
            controls.enabled = true
            stop.current = null
            setBusy('')
        }
        const failed = () => {
            complete = false
            finish()
            setMessage('Capture interrupted. Check the 3D preview or try another browser.')
        }
        setMessage('')
        stop.current = finish
        controls.enabled = false
        setBusy(record ? 'Recording' : 'Playing')
        try {
            if (record) {
                stream = canvas.captureStream(30)
                recorder = new MediaRecorder(stream, { videoBitsPerSecond: 8000000 })
                const chunks: Blob[] = []
                recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
                recorder.onerror = failed
                recorder.onstop = () => {
                    if (!complete) return
                    if (!chunks.length) return failed()
                    const type = chunks[0].type || recorder?.mimeType || 'video/webm'
                    download(new Blob(chunks, { type }), type.includes('mp4') ? 'mp4' : 'webm')
                }
            }
            const duration = seconds * 1000 * (views.length - 1)
            let start: number | undefined
            const tick = (now: number) => {
                try {
                    const t = start === undefined ? 0 : (now - start) / duration
                    go(creatorPose(views, t))
                    if (!scene.current?.drawCreatorFrame(controls.object as PerspectiveCamera, canvas)) return failed()
                    if (start === undefined) {
                        start = now
                        recorder?.start()
                    }
                    if (t < 1) frame = requestAnimationFrame(tick)
                    else {
                        complete = true
                        finish()
                    }
                } catch { failed() }
            }
            frame = requestAnimationFrame(tick)
        } catch { failed() }
    }

    return <dialog ref={dialog} aria-label="Creator Mode" onCancel={exit} onKeyDown={event => event.stopPropagation()}
        className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-neutral-950 p-0 text-white open:flex open:flex-col">
        <header className="flex flex-wrap items-center justify-between gap-2 p-3">
            <strong>Creator Mode</strong>
            <button type="button" className={button} disabled={!!busy} onClick={() => {
                setReady(false)
                setPortrait(!portrait)
            }}>{portrait ? '9:16 · Portrait' : '16:9 · Landscape'} ⇄</button>
            <button type="button" className={button} onClick={exit}>Exit · Esc</button>
        </header>
        <div className="flex min-h-0 flex-1 items-center justify-center bg-black">
            <canvas ref={output} width={portrait ? 1080 : 1920} height={portrait ? 1920 : 1080}
                className="max-h-full max-w-full touch-none" aria-label="Camera preview" />
        </div>
        <div className="max-h-[45dvh] overflow-auto p-3 text-center">
            <p role="status" className="mb-2 text-xs text-neutral-300">{message || busy || (!ready ? 'Preparing scene…' :
                'Drag to orbit · Right-drag to pan · Scroll to zoom · Add two views to play · Save the project to keep these camera stops.')}</p>
            <div className="mb-2 flex items-center justify-center gap-2">
                <button type="button" className={button + ' shrink-0'} disabled={!ready || !!busy} onClick={() => {
                    const controls = rig.current!
                    onChange([...views, { id: uid(), label: 'Shot ' + (views.length + 1),
                        position: controls.object.position.toArray(), target: controls.target.toArray() }])
                }}>+ Add view</button>
                {!!views.length && <div className="flex gap-2 overflow-x-auto">{views.map(view =>
                    <div className="flex shrink-0 items-center rounded-lg bg-white/10" key={view.id}>
                        <button type="button" className="px-3 py-2 text-sm" disabled={!ready || !!busy} onClick={() => go(view)}>{view.label}</button>
                        <button type="button" disabled={!!busy} aria-label={'Remove saved view ' + view.label}
                            className="p-2" onClick={() => onChange(views.filter(v => v.id !== view.id))}><X size={14} /></button>
                    </div>)}</div>}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
                <select aria-label="Duration between views" className="rounded-lg bg-neutral-800 p-2 text-sm" disabled={!!busy}
                    value={seconds} onChange={event => setSeconds(Number(event.target.value))}>
                    {[2, 3, 5, 8].map(n => <option key={n} value={n}>{n}s per move</option>)}
                </select>
                {busy ? <button type="button" className={button} onClick={() => stop.current?.()}>Cancel</button> : <>
                    <button type="button" className={button} disabled={!ready || views.length < 2} onClick={() => play(false)}>Play path</button>
                    {canRecord && <button type="button" className={button} disabled={!ready || views.length < 2} onClick={() => play(true)}>Record video</button>}
                    <button type="button" className="rounded-lg bg-white px-3 py-2 text-sm text-black disabled:opacity-40" disabled={!ready}
                        onClick={() => {
                            try {
                                output.current!.toBlob(blob => blob ? download(blob, 'png') : setMessage('PNG export failed.'))
                            } catch { setMessage('PNG export failed. Check external textures.') }
                        }}>Save PNG</button>
                </>}
            </div>
        </div>
    </dialog>
}
