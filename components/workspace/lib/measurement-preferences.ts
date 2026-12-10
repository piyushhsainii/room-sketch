import { useSyncExternalStore } from 'react'
import { isDisplayUnit, type DisplayUnit } from './measurement-units'

const preferenceEvent = 'floorplan-display-unit-change'
let sessionUnit: DisplayUnit = 'm'
let storageFailed = false
function snapshot(): DisplayUnit {
    if (storageFailed) return sessionUnit
    try {
        const saved = localStorage.getItem('floorplan-display-unit')
        return isDisplayUnit(saved) ? saved : sessionUnit
    } catch { return sessionUnit }
}
function subscribe(notify: () => void) {
    window.addEventListener('storage', notify)
    window.addEventListener(preferenceEvent, notify)
    return () => {
        window.removeEventListener('storage', notify)
        window.removeEventListener(preferenceEvent, notify)
    }
}
export function useDisplayUnit(): readonly [DisplayUnit, (unit: DisplayUnit) => void] {
    const unit = useSyncExternalStore(subscribe, snapshot, (): DisplayUnit => 'm')
    return [unit, (next: DisplayUnit) => {
        sessionUnit = next
        try { localStorage.setItem('floorplan-display-unit', next) } catch { storageFailed = true }
        window.dispatchEvent(new Event(preferenceEvent))
    }]
}
