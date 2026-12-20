import { useEffect, useState, useSyncExternalStore } from 'react'
import { createClient } from '@/lib/supabase/client'
import { readPreferences } from '@/lib/account-preferences'
import { isDisplayUnit, type DisplayUnit } from './measurement-units'

const preferenceEvent = 'floorplan-display-unit-change'
let sessionUnit: DisplayUnit | null = null
let storageFailed = false
function snapshot(): DisplayUnit | null {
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
    const override = useSyncExternalStore(subscribe, snapshot, () => null)
    const [accountDefault, setAccountDefault] = useState<DisplayUnit>('m')
    useEffect(() => {
        if (override || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return
        const { data: { subscription } } = createClient().auth.onAuthStateChange((_event, session) => {
            const preferences = readPreferences(session?.user.user_metadata, '')
            setAccountDefault(preferences.unit === 'imperial' ? 'ft-in' : 'm')
        })
        return () => subscription.unsubscribe()
    }, [override])
    const unit = override ?? accountDefault
    return [unit, (next: DisplayUnit) => {
        sessionUnit = next
        try { localStorage.setItem('floorplan-display-unit', next) } catch { storageFailed = true }
        window.dispatchEvent(new Event(preferenceEvent))
    }]
}
