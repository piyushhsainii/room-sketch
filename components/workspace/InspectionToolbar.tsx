import { Box, Layers, ScanLine, SquareSplitHorizontal, X } from 'lucide-react'
import type { Floor } from './lib/floor-data'
import type { InspectionMode } from './mesh/inspection-wall'

export const inspectionModes = [
    { mode: 'solid', label: 'Solid', icon: Box },
    { mode: 'cutaway', label: 'Cutaway', icon: SquareSplitHorizontal },
    { mode: 'xray', label: 'X-Ray', icon: ScanLine },
] as const

const button = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700'
const active = 'bg-indigo-800 text-white'
const inactive = 'text-neutral-800 hover:bg-neutral-100'

export function InspectionToolbar({ mode, onMode, floors, visibleFloors, isolated, onFloor, onIsolate, spacing,
    onSpacing, xrayOpacity, onXrayOpacity, onCamera, coach, onDismiss, nudge, onDismissNudge }: {
    mode: InspectionMode; onMode: (mode: InspectionMode) => void
    xrayOpacity: number; onXrayOpacity: (value: number) => void
    floors: Floor[]; visibleFloors: ReadonlySet<string>; isolated: boolean
    onFloor: (id: string) => void; onIsolate: () => void; spacing: number; onSpacing: (value: number) => void
    onCamera: (preset: 'preset-top' | 'preset-iso') => void
    coach: boolean; onDismiss: () => void; nudge: boolean; onDismissNudge: () => void
}) {
    return <div className="pointer-events-none absolute inset-x-2 top-16 z-10 flex flex-wrap items-start gap-2 text-neutral-900">
        <div className="pointer-events-auto relative">
            <div role="group" aria-label="3D view mode" className="flex flex-wrap gap-0.5 rounded-xl border border-neutral-300 bg-white p-0.5 shadow-sm">
                {inspectionModes.map(({ mode: value, label, icon: Icon }) => <button key={value} type="button"
                    aria-pressed={mode === value} title={`${label} · X to cycle views`} className={`${button} ${mode === value ? active : inactive}`}
                    onClick={() => onMode(value)}><Icon size={15} aria-hidden="true" />{label}</button>)}
            </div>
            {(coach || nudge) && mode === 'solid' && <div className="absolute top-full left-0 mt-2 flex w-max max-w-[240px] items-center gap-1 rounded-lg border border-indigo-300 bg-white p-1 text-xs shadow-md">
                <button type="button" className={`${button} ${inactive}`} onClick={() => onMode('cutaway')}>
                    {coach ? 'See inside · Try Cutaway' : 'Hide walls'}
                </button>
                <button type="button" aria-label="Dismiss view hint" className={`${button} ${inactive}`}
                    onClick={coach ? onDismiss : onDismissNudge}><X size={14} /></button>
            </div>}
        </div>
        {mode === 'xray' && <label className="pointer-events-auto flex min-h-10 flex-wrap items-center gap-2 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-medium shadow-sm">
            Wall opacity
            <input type="range" min="0" max="100" step="1" value={Math.round(xrayOpacity * 100)}
                aria-label="X-Ray wall opacity" aria-valuetext={`${Math.round(xrayOpacity * 100)}% opaque`}
                className="w-28 accent-indigo-800"
                onChange={event => onXrayOpacity(event.currentTarget.valueAsNumber / 100)} />
            <span className="w-8 text-right tabular-nums">{Math.round(xrayOpacity * 100)}%</span>
        </label>}
        {mode === 'xray' && <button type="button" className={`pointer-events-auto border border-indigo-800 bg-white shadow-sm ${button} ${inactive}`}
            onClick={() => onMode('solid')}>Exit X-Ray</button>}
        {mode !== 'solid' && <details className="pointer-events-auto relative rounded-xl border border-neutral-300 bg-white shadow-sm">
            <summary className={`cursor-pointer list-none ${button} ${inactive}`}><Layers size={15} aria-hidden="true" />Floors & camera</summary>
            <div className="absolute left-0 top-full mt-1 grid w-56 max-w-[70vw] gap-2 rounded-xl border border-neutral-300 bg-white p-2 shadow-md">
                <div role="group" aria-label="Floor visibility" className="flex max-h-40 flex-wrap gap-1 overflow-auto">
                    {floors.map(floor => {
                        const visible = visibleFloors.has(floor.id)
                        return <button key={floor.id} type="button" disabled={isolated || floors.length === 1 || (visible && visibleFloors.size === 1)} aria-pressed={visible}
                            className={`max-w-full truncate border border-neutral-200 ${button} ${visible ? active : inactive}`}
                            onClick={() => onFloor(floor.id)}>{floor.label}</button>
                    })}
                </div>
                {floors.length > 1 && <>
                    <button type="button" aria-pressed={isolated} className={`border border-neutral-200 ${button} ${isolated ? active : inactive}`}
                        onClick={onIsolate}>Isolate active floor</button>
                    <label className="grid gap-1 px-1 text-xs font-medium">
                        Floor spacing · {spacing.toFixed(1)} m
                        <input type="range" min="0" max="5" step="0.25" value={spacing} disabled={isolated}
                            onChange={event => onSpacing(event.currentTarget.valueAsNumber)} />
                    </label>
                </>}
                <div className="flex gap-1">
                    <button type="button" className={`${button} ${inactive}`} onClick={() => onCamera('preset-top')}>Top-down</button>
                    <button type="button" className={`${button} ${inactive}`} onClick={() => onCamera('preset-iso')}>3/4 view</button>
                </div>
            </div>
        </details>}
    </div>
}
