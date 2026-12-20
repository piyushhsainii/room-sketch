import { measurementUnits, type Unit } from '@/lib/account-preferences'
import { useEffect, useState } from 'react'
import { calibrationScale, type TracingImage } from './lib/practical-features'
import { saveTracingImage } from './lib/practical-storage'
import { menuButton } from '../ui/editor-menu-theme'

export function TraceImport({ onApply, unit = 'metric' }: { onApply: (image: TracingImage) => void; unit?: Unit }) {
    const [file, setFile] = useState<File | null>(null)
    const [url, setUrl] = useState('')
    const [size, setSize] = useState({ width: 0, height: 0 })
    const [points, setPoints] = useState<{ x: number; y: number }[]>([])
    const [distance, setDistance] = useState<{ value: string; unit: Unit } | null>(null)
    // Preserve a typed distance if an account preference arrives during calibration.
    const units = measurementUnits(distance?.unit ?? unit)
    const distanceValue = distance?.value ?? '5'
    const [cursor, setCursor] = useState({ x: 0, y: 0 })
    function choosePoint(point: { x: number; y: number }) {
        setCursor(point)
        setPoints(previous => previous.length === 2 ? [point] : [...previous, point])
    }
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    async function loadExample() {
        setBusy(true)
        setError('')
        try {
            const response = await fetch('/demo-office-reference.png')
            if (!response.ok) throw new Error('The example image could not be loaded.')
            const blob = await response.blob()
            setPoints([])
            setSize({ width: 0, height: 0 })
            const example = new File([blob], 'office-reference.png', { type: 'image/png' })
            setFile(example)
            setUrl(URL.createObjectURL(example))
        } catch {
            setError('The example image could not be loaded. Choose a local image instead.')
        } finally {
            setBusy(false)
        }
    }
    useEffect(() => {
        if (url) return () => URL.revokeObjectURL(url)
    }, [url])
    async function apply() {
        if (!file || points.length !== 2 || !size.width) return
        setBusy(true)
        setError('')
        try {
            const scale = calibrationScale(points[0], points[1], units.toMetres(Number(distanceValue)))
            const id = crypto.randomUUID()
            await saveTracingImage(id, file)
            onApply({ id, width: size.width * scale, height: size.height * scale, x: 0, z: 0, opacity: 0.35 })
            setDistance(null)
            setFile(null)
            setUrl('')
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Unable to store tracing image.')
        } finally { setBusy(false) }
    }
    return <div className="space-y-3">
        <p className="text-sm text-neutral-600">Import a PNG, JPEG or WebP plan for tracing. The source image stays on this device.</p>
        <input type="file" disabled={busy} accept="image/png,image/jpeg,image/webp" aria-label="Import tracing image"
            className="block w-full text-sm" onChange={event => {
                const next = event.target.files?.[0]
                setError('')
                if (!next) return
                if (!['image/png', 'image/jpeg', 'image/webp'].includes(next.type) || next.size > 10 * 1024 * 1024) {
                    setError('Choose a PNG, JPEG or WebP image smaller than 10 MB.')
                    return
                }
                setPoints([])
                setSize({ width: 0, height: 0 })
                setFile(next)
                setUrl(URL.createObjectURL(next))
            }} />
        <button type="button" disabled={busy} onClick={loadExample} className={menuButton + ' border border-neutral-200'}>Use office reference image</button>
        {url && <>
            <p className="text-sm">Click two points a known distance apart, or use arrow keys and Enter. Hold Shift to move 10 pixels.</p>
            <p role="status" className="text-xs">{points.length}/2 selected · Cursor {Math.round(cursor.x)}, {Math.round(cursor.y)} px</p>
            <button type="button" aria-label="Choose calibration points" className="group relative block w-full cursor-crosshair"
                onKeyDown={event => {
                    if (!size.width || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
                    event.preventDefault()
                    const step = event.shiftKey ? 10 : 1
                    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
                    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
                    setCursor(p => ({ x: Math.max(0, Math.min(size.width, p.x + dx)), y: Math.max(0, Math.min(size.height, p.y + dy)) }))
                }}
                onClick={event => {
                    const rect = event.currentTarget.getBoundingClientRect()
                    if (!size.width) return
                    choosePoint(event.detail === 0 ? cursor : { x: (event.clientX - rect.left) / rect.width * size.width, y: (event.clientY - rect.top) / rect.height * size.height })
                }}>
                <img src={url} alt="Plan to calibrate" className="block h-auto w-full" onError={() => setError('This image could not be decoded.')}
                    onLoad={event => {
                        const img = event.currentTarget
                        if (img.naturalWidth > 8192 || img.naturalHeight > 8192) {
                            setError('Resize the image to at most 8192 pixels per side.')
                            setSize({ width: 0, height: 0 })
                        } else {
                            setCursor({ x: Math.floor(img.naturalWidth / 2), y: Math.floor(img.naturalHeight / 2) })
                            setSize({ width: img.naturalWidth, height: img.naturalHeight })
                        }
                    }} />
                {size.width > 0 && <span aria-hidden className="pointer-events-none absolute hidden h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-black ring-2 ring-white group-focus-visible:block"
                    style={{ left: cursor.x / size.width * 100 + '%', top: cursor.y / size.height * 100 + '%' }} />}
                {points.map((point, i) => <span key={i} className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-blue-600"
                    style={{ left: point.x / size.width * 100 + '%', top: point.y / size.height * 100 + '%' }} />)}
            </button>
            <label className="block text-sm">Distance between points ({units.lengthLabel})
                <input type="number" min="0.01" step="any" value={distanceValue} onChange={event => setDistance({ value: event.target.value, unit: distance?.unit ?? unit })}
                    className="mt-1 w-full rounded-lg border border-neutral-200 p-2" />
            </label>
            <button type="button" disabled={busy || points.length !== 2 || !size.width} onClick={apply}
                className={menuButton + ' bg-neutral-900 text-white'}>{busy ? 'Importing…' : 'Use calibrated image'}</button>
        </>}
        {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    </div>
}
