import { useMemo, useSyncExternalStore } from 'react'

export const grades = {
    Natural: [1, 1, 1, 1, 1],
    Architectural: [1, 1, 1.01, 1.06, .92],
    Warm: [1.06, 1, .91, 1.02, 1.03],
    Cinematic: [1.04, 1, .96, 1.12, .87],
}
export const visualDefaults = {
    daylight: true, bounce: true, landscape: true, mirrors: true, glass: true, ao: true, adaptive: true,
    autoExposure: false, exposure: 1.04, bloom: .08, grade: 'Natural' as keyof typeof grades,
}
export type VisualSettings = typeof visualDefaults
const key = 'roomsketch:visual-settings'
const changed = key + '-changed'
function subscribe(listener: () => void) {
    window.addEventListener('storage', listener)
    window.addEventListener(changed, listener)
    return () => {
        window.removeEventListener('storage', listener)
        window.removeEventListener(changed, listener)
    }
}
function read() {
    try { return localStorage.getItem(key) } catch { return null }
}
export function parseSettings(raw: string | null): VisualSettings {
    const result = { ...visualDefaults }
    if (!raw) return result
    try {
        const value = JSON.parse(raw)
        for (const name of Object.keys(result) as (keyof VisualSettings)[]) {
            const setting = value[name]
            if (name === 'grade') {
                if (typeof setting === 'string' && Object.hasOwn(grades, setting)) result.grade = setting as VisualSettings['grade']
            } else if (name === 'exposure' || name === 'bloom') {
                if (Number.isFinite(setting)) result[name] = name === 'bloom' ? Math.max(0, Math.min(.3, setting)) : Math.max(.5, Math.min(2, setting))
            } else if (typeof setting === 'boolean') result[name] = setting
        }
    } catch { return result }
    return result
}
function update(patch: Partial<VisualSettings>) {
    localStorage.setItem(key, JSON.stringify({ ...parseSettings(read()), ...patch }))
    window.dispatchEvent(new Event(changed))
}
export function useVisualSettings() {
    const raw = useSyncExternalStore(subscribe, read, () => null)
    return [useMemo(() => parseSettings(raw), [raw]), update] as const
}
