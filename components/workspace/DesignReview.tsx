'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { X, MapPin, ArrowRight, RotateCcw } from 'lucide-react'
import { corners, defaults, type Point, type Targets } from './lib/design-geometry'
import type { Overlay, Review, ReviewRequest, proposeMove, Move } from './lib/design-review'
import type { ProjectFloorPlan } from './lib/floor-data'
import { FURNITURE_LABELS } from './lib/furniture-constants'
import { formatLength, type DisplayUnit } from './lib/measurement-units'

const button = 'rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium hover:bg-neutral-100 disabled:opacity-50'
const modes = ['Issues', 'Clearance', 'Door swings', 'Routes', 'Heatmap'] as const
const coordinates = (points: Point[]) => points.map(p => p.x + ',' + p.z).join(' ')
type Result = { review?: Review; suggestion?: ReturnType<typeof proposeMove>; error?: string }
type Props = { plan: ProjectFloorPlan; unit: DisplayUnit; onClose: () => void
    onApply: (move: Move) => void; onShow: (overlay: Overlay, focus?: { id: string; point: Point }) => void }

function Heatmap({ field, width }: { field: NonNullable<Review['field']>; width: number }) {
    const paths = useMemo(() => {
        const runs = ['', '', '', '']
        const category = (v: number) => v < 0 ? -1 : !v ? 0 : v < 40 ? 1 : v < width * 100 ? 2 : 3
        for (let i = 0; i < field.values.length;) {
            const start = i, color = category(field.values[i++])
            while (i % field.cols && i < field.values.length && category(field.values[i]) === color) i++
            if (color >= 0) runs[color] += 'M' + (start % field.cols - .5) + ' ' + (Math.floor(start / field.cols) - .5) + 'h' + (i-start) + 'v1h-' + (i-start) + 'Z'
        }
        return runs
    }, [field, width])
    return <g transform={`translate(${field.x} ${field.z}) scale(${field.step})`} opacity=".55">
        {paths.map((d,i) => <path key={i} d={d} fill={['#dc2626','#fb923c','#fde047','#5eead4'][i]} />)}
    </g>
}

export default function DesignReview({ plan, onClose, onApply, onShow, unit }: Props) {
    const dialog = useRef<HTMLDialogElement>(null)
    const floor = plan.floors.find(f => f.id === plan.activeFloorId)!
    const [mode, setMode] = useState<typeof modes[number]>('Issues')
    const [width, setWidth] = useState(.8)
    const [targets, setTargets] = useState(defaults)
    const [pick, setPick] = useState<'from' | 'to'>('from')
    const [points, setPoints] = useState<{ from?: Point; to?: Point }>({})
    const [routeIndex, setRouteIndex] = useState(0)
    const [issue, setIssue] = useState<number>()
    const [state, setState] = useState<{ request: ReviewRequest; issue?: number; result: Result }>()
    const [selected, setSelected] = useState(0)
    const request = useMemo(() => ({ floorId: floor.id, width, targets, ...points,
        incoming: plan.floors.flatMap(f => f.state.stairs.filter(s => s.toLevel === floor.id)) }), [floor, plan.floors, width, targets, points])
    useEffect(() => {
        const node = dialog.current!
        node.showModal()
        return () => node.close()
    }, [])
    useEffect(() => {
        let worker: Worker | undefined
        const fail = () => setState({ request, issue, result: { error: 'Review unavailable. Close and reopen to retry.' } })
        const timer = setTimeout(() => {
            try {
                worker = new Worker(new URL('./lib/design-review.worker.ts', import.meta.url))
                worker.onerror = fail
                worker.onmessage = event => setState({ request, issue, result: event.data })
                worker.postMessage({ fp: floor.state, request, issue })
            } catch { fail() }
        }, 80)
        return () => { clearTimeout(timer); worker?.terminate() }
    }, [request, floor, issue])
    const result = state?.request === request && state.issue === issue ? state.result : undefined
    const suggestion = result?.suggestion
    const review = suggestion?.after ?? result?.review
    const route = review?.routes[routeIndex] ?? review?.routes[0]
    const active = review?.issues[selected] ?? review?.issues[0]
    const length = (n: number) => formatLength(n, unit)
    const name = (id: string) => {
        const item = review?.obstacles.find(o => o.id === id)
        return item ? FURNITURE_LABELS[item.type] ?? item.type.replaceAll('_',' ') : review?.doors.find(d => d.opening.id === id)?.opening.type ?? 'wall'
    }
    const all = review ? [...review.spaces.flatMap(s => s.polygon), ...review.obstacles.flatMap(o => corners(o.box)),
        ...review.zones.flatMap(s => s.polygon), ...review.walls.flatMap(w => [w.a,w.b])] : []
    const bounds = all.reduce((b,p) => ({
        left: Math.min(b.left,p.x-.5), top: Math.min(b.top,p.z-.5), right: Math.max(b.right,p.x+.5), bottom: Math.max(b.bottom,p.z+.5),
    }), { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity })
    const viewBox = all.length ? [bounds.left, bounds.top, bounds.right-bounds.left, bounds.bottom-bounds.top].join(' ') : '0 0 10 10'
    const routing = mode === 'Routes' || mode === 'Heatmap'
    const zones = review?.zones.filter(z => mode === 'Clearance' ? z.kind === 'access' : mode === 'Door swings' ? z.kind === 'swing' : mode === 'Issues' && z.blocked) ?? []
    function show(locate: boolean) {
        if (!review || suggestion) return
        onShow({ issues: review.issues, obstacles: review.obstacles, zones, path: routing ? route?.path ?? [] : [] },
            locate && active ? { id: active.ids[0], point: active.point } : undefined)
    }
    return <dialog ref={dialog} aria-label="Design Intelligence" onCancel={onClose} onKeyDown={e => e.stopPropagation()}
        className="fixed inset-0 m-auto max-h-[94dvh] w-[min(1060px,96vw)] overflow-auto rounded-2xl border border-neutral-200 bg-white p-5 text-sm text-neutral-900 shadow-xl backdrop:bg-black/40">
        <header className="flex items-center justify-between gap-4">
            <div><h2 className="text-xl font-semibold tracking-tight">Design Intelligence</h2>
                <p className="text-xs text-neutral-600">{floor.label} · Furniture and circulation review</p></div>
            <button type="button" className={button} onClick={onClose} aria-label="Close design review"><X size={16} /></button>
        </header>
        <div className="my-4 flex flex-wrap items-center gap-2">
            {modes.map(m => <button type="button" key={m} aria-pressed={mode === m} onClick={() => { setMode(m); setIssue(undefined) }}
                className={mode === m ? 'rounded-lg bg-neutral-900 px-3 py-2 text-xs font-medium text-white' : button}>{m}</button>)}
            <label className="ml-auto text-xs">Route width
                <select className="ml-2 rounded-lg border border-neutral-300 p-2" value={width} onChange={e => { setWidth(Number(e.target.value)); setIssue(undefined) }}>
                    {[.6,.75,.8,.9,1,1.2,1.5,1.8,2].map(n => <option key={n} value={n}>{length(n)}</option>)}
                </select>
            </label>
        </div>
        <details className="mb-3 text-xs"><summary className="cursor-pointer font-medium">Furniture clearance targets · metres</summary>
            <div className="mt-2 flex flex-wrap gap-3">{(Object.keys(targets) as (keyof Targets)[]).map(key =>
                <label key={key} className="capitalize">{key} {targets[key].toFixed(2)} m
                    <input className="block" type="range" min=".1" max="2" step=".05" value={targets[key]}
                        onChange={e => { setIssue(undefined); setTargets({ ...targets, [key]: Number(e.target.value) }) }} /></label>)}</div>
        </details>
        {!result ? <p role="status" className="py-20 text-center">Checking layout…</p> : !review ? <p role="alert">{result.error}</p> :
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0">
                <svg aria-label="Floor review map" viewBox={viewBox} className={'h-[min(49vh,470px)] w-full rounded-xl border border-neutral-200 bg-neutral-50 ' + (routing ? 'cursor-crosshair' : '')}
                    onClick={e => {
                        if (!routing) return
                        const matrix = e.currentTarget.getScreenCTM()
                        if (!matrix) return
                        const p = new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse())
                        setPoints({ ...points, [pick]: { x:p.x, z:p.y } }); setPick(pick === 'from' ? 'to' : 'from'); setRouteIndex(0)
                    }}>
                    {review.spaces.map(s => <polygon key={s.id} points={coordinates(s.polygon)} stroke="#cbd5e1" strokeWidth=".025" fill="white" />)}
                    {mode === 'Heatmap' && review.field && <Heatmap field={review.field} width={width} />}
                    {review.walls.filter(w => w.bottom < 1.8 && w.top > .05).map((w,i) => <line key={i} x1={w.a.x} y1={w.a.z} x2={w.b.x} y2={w.b.z} stroke="#475569" strokeWidth={w.thickness} />)}
                    {review.doors.filter(d => d.opening.type === 'window').map(d => <line key={d.opening.id} x1={d.a.x} y1={d.a.z} x2={d.b.x} y2={d.b.z} stroke="#7dd3fc" strokeWidth=".09" />)}
                    {zones.map((s,i) => <polygon key={i} fillOpacity=".22" fill={s.blocked ? '#ea580c' : '#0d9488'} stroke={s.blocked ? '#ea580c' : '#0d9488'} strokeDasharray=".1 .05" strokeWidth=".035" points={coordinates(s.polygon)} />)}
                    {review.obstacles.map(o => {
                        const focus = !routing && active?.ids.includes(o.id)
                        return <polygon key={o.id} points={coordinates(corners(o.box))} fill={focus ? '#fecaca' : '#cbd5e1'} stroke={focus ? '#b91c1c' : '#64748b'} strokeWidth=".04">
                            <title>{name(o.id)}</title></polygon>
                    })}
                    {suggestion && result.review?.obstacles.filter(o => o.id === suggestion.move.id).map(o =>
                        <polygon key={o.id} points={coordinates(corners(o.box))} fill="none" stroke="#be123c" strokeWidth=".05" strokeDasharray=".12 .05" />)}
                    {suggestion && <circle cx={suggestion.move.x} cy={suggestion.move.z} r=".14" fill="#16a34a" />}
                    {routing && route?.path.length ? <circle cx={route.path[route.path.length - 1].x} cy={route.path[route.path.length - 1].z} r=".13" fill="#2563eb" /> : null}
                    {routing && route && <polyline points={coordinates(route.path)} fill="none" stroke="#2563eb" strokeWidth=".09" />}
                    {routing && [review.start?.p,points.to,route?.bottleneck].map((p,i) => p && <circle key={i} cx={p.x} cy={p.z} r={i === 2 ? .16 : .11} strokeWidth=".05" stroke={['#0d9488','#2563eb','#ea580c'][i]} fill={i===2?'none':'white'} />)}
                    {!routing && active && <circle cx={active.point.x} cy={active.point.z} r=".15" stroke="#be123c" strokeWidth=".06" fill="white" />}
                </svg>
                {routing && <div className="my-2 flex flex-wrap items-center gap-2 text-xs">
                    {(['from','to'] as const).map(key => <button key={key} aria-pressed={pick === key}
                        className={button + (pick === key ? ' bg-blue-50 ring-1 ring-blue-600' : '')}
                        onClick={() => setPick(key)}>{key === 'from' ? 'Set start' : 'Set destination'}</button>)}
                    <span>Click the map to set the {pick === 'from' ? 'start' : 'destination'}.</span>
                    <button className={button} onClick={() => { setPoints({}); setPick('from'); setRouteIndex(0) }}><RotateCcw className="inline" size={13} /> Reset</button>
                    <span>Orange ring marks the tightest sample.</span>
                </div>}
                <p className="mt-2 text-xs leading-5 text-neutral-600">{mode === 'Heatmap' ? 'Red blocked · Orange under 40 cm · Yellow below target · Teal meets target. ' : 'Dashed zones show access space or door movement. '}
                    {review.field && <>Grid {length(review.field.step)} · Widths capped at {length(2)}. </>}Estimates use bounding boxes and open doorways. Verify dimensions on site.</p>
            </div>
            <div className="min-w-0">
                <p className="mb-2 font-semibold">{review.issues.length} {review.issues.length === 1 ? 'finding' : 'findings'} · {review.routes.filter(r => r.status === 'clear').length}/{review.routes.length} routes clear</p>
                {review.note && <p className="mb-2 rounded-lg bg-amber-50 p-2 text-xs">{review.note}</p>}
                {suggestion ? <div role="status" className="space-y-3 rounded-xl bg-emerald-50 p-4">
                    <strong>Preview move</strong><p>Move {name(suggestion.move.id)} by {length(suggestion.move.distance)}. The dashed outline marks the original position.</p>
                    <p>Findings {result.review?.issues.length} → {review.issues.length}. Check the new position before applying.</p>
                    <button className={button} onClick={() => onApply(suggestion.move)}>Apply move</button>{' '}
                    <button className={button} onClick={() => setIssue(undefined)}>Cancel</button>
                </div> : <>
                <div className="max-h-[34vh] space-y-2 overflow-auto">
                    {routing ? <>
                        <p className="text-xs text-neutral-600">From {review.start?.label ?? 'unknown'} to room samples, stairs and the first 50 access zones. Select a route to inspect it.</p>
                        {review.routes.map((r,i) => <button key={i} onClick={() => setRouteIndex(i)}
                            className={button + ' block w-full text-left ' + (r === route ? 'bg-blue-50' : '')}>
                            <strong>{r.label} · {r.status}</strong>
                            {r.status === 'narrow' && <span className="mt-1 block">Short by {length(width - r.width)}</span>}
                            {r.status === 'blocked' && <span className="mt-1 block">No sampled route at 40 cm or wider. Check openings and obstacles.</span>}
                            {r.path.length > 0 && <span className="mt-1 block">Width ~{length(r.width)} · Travel {length(r.distance)}{r.obstruction ? ' · Near ' + name(r.obstruction) : ''}</span>}
                        </button>)}
                    </> : <>
                        {review.issues.length > 200 && <p>Showing the first 200 findings. Review this floor again after edits.</p>}
                        {!review.issues.length && <p>No conflicts detected in the checked geometry.</p>}
                        {review.issues.slice(0, 200).map((f,i) => <button key={i} onClick={() => {setSelected(i);setIssue(undefined)}} className={button + ' block w-full text-left ' + (f === active ? 'bg-neutral-100' : '')}>
                            <strong className={f.severity === 'error' ? 'text-red-700' : 'text-amber-800'}>{f.severity} · {f.rule.replaceAll('_',' ')}</strong>
                            <span className="mt-1 block">{f.ids.map(name).join(' / ')} · {f.message}</span>
                            {f.target !== undefined && <span className="mt-1 block">{length(f.available ?? 0)} available · {length(f.target)} target</span>}
                        </button>)}
                    </>}
                </div>
                {!routing && active && <div className="mt-3 flex flex-wrap gap-2">
                    <button className={button} onClick={() => show(true)}><MapPin size={13} className="inline" /> Locate</button>
                    <button className={button} onClick={() => setIssue(review.issues.indexOf(active))}>Suggest move</button>
                </div>}
                {issue !== undefined && <p role="status" className="mt-2 text-xs">No verified move within the search limits. Adjust the layout manually.</p>}
                <button className="mt-3 rounded-lg bg-neutral-900 px-4 py-2 text-xs font-medium text-white" onClick={() => show(false)}>Show in editor <ArrowRight size={14} className="inline" /></button>
                </>}
            </div>
        </div>}
    </dialog>
}
