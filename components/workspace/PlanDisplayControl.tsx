'use client'

import { useEffect, useRef, type RefObject } from 'react'
import { DISPLAY_UNITS, DISPLAY_UNIT_LABELS, isDisplayUnit, type DisplayUnit } from './lib/measurement-units'
import { menuSurface } from '../ui/editor-menu-theme'

type PlanClarity = 'clean' | 'detailed' | 'measurements'

export function PlanDisplayControl({ id, clarity, onClarity, unit, onUnit, onClose, dockRef, triggerRef }: {
    id: string
    clarity: PlanClarity
    onClarity: (value: PlanClarity) => void
    unit: DisplayUnit
    onUnit: (value: DisplayUnit) => void
    onClose: () => void
    dockRef: RefObject<HTMLDivElement | null>
    triggerRef: RefObject<HTMLButtonElement | null>
}) {
    const selectedRef = useRef<HTMLButtonElement>(null)
    useEffect(() => {
        selectedRef.current?.focus({ preventScroll: true })
        const dismiss = (event: PointerEvent) => {
            if (event.target instanceof Node && !dockRef.current?.contains(event.target)) onClose()
        }
        document.addEventListener('pointerdown', dismiss, true)
        return () => document.removeEventListener('pointerdown', dismiss, true)
    }, [dockRef, onClose])

    return <div id={id} role="group" aria-label="Floor plan settings"
        className={`${menuSurface} absolute bottom-full left-0 z-30 mb-2 w-80 max-w-[calc(100vw-2rem)] space-y-4 p-4`}
        onKeyDown={event => {
            if (event.key !== 'Escape') return
            event.stopPropagation()
            onClose()
            triggerRef.current?.focus({ preventScroll: true })
        }}>
        <h2 className="text-sm font-semibold text-neutral-950">Floor plan</h2>
        <div role="group" aria-label="Plan clarity" className="flex gap-1 rounded-lg bg-neutral-100 p-1">
            {(['clean', 'detailed', 'measurements'] as const).map(mode => <button key={mode}
                ref={clarity === mode ? selectedRef : undefined} type="button" aria-pressed={clarity === mode}
                onClick={() => onClarity(mode)}
                className={`min-h-10 flex-1 rounded-md px-2 text-xs font-semibold capitalize focus-visible:outline-2 focus-visible:outline-indigo-700 ${clarity === mode ? 'bg-indigo-800 text-white' : 'text-neutral-800 hover:bg-white'}`}>
                {mode}
            </button>)}
        </div>
        <label className="flex items-center justify-between gap-3 text-xs font-medium text-neutral-800">
            Display units
            <select aria-label="2D display units (inputs remain metres)" value={unit}
                onChange={event => { if (isDisplayUnit(event.target.value)) onUnit(event.target.value) }}
                className="min-h-10 rounded-md border border-neutral-300 bg-white px-2 text-xs focus-visible:outline-2 focus-visible:outline-indigo-700">
                {DISPLAY_UNITS.map(value => <option key={value} value={value}>{DISPLAY_UNIT_LABELS[value]}</option>)}
            </select>
        </label>
        <p className="text-xs leading-5 text-neutral-600">Display only; drawing inputs remain in metres.{clarity === 'measurements' ? ' Zoom in for more dimensions.' : ''}</p>
    </div>
}
