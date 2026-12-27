import { useSyncExternalStore } from 'react'

export type SceneQuality = 'performance' | 'balanced' | 'high'
const key = 'roomsketch:scene-quality'
const changed = 'roomsketch:scene-quality-changed'

export type QualityPreference = SceneQuality | 'auto'
let effective: SceneQuality = 'balanced'
const current = () => effective
export function setAutomaticQuality(next: SceneQuality) {
    if (effective === next || read() !== 'auto') return
    effective = next
    window.dispatchEvent(new Event(changed))
}

function read(): QualityPreference {
    try {
        const value = localStorage.getItem(key)
        if (value === 'auto' || value === 'performance' || value === 'high') return value
    } catch { /* The default also works when storage is blocked. */ }
    return 'balanced'
}

function subscribe(listener: () => void) {
    window.addEventListener('storage', listener)
    window.addEventListener(changed, listener)
    return () => {
        window.removeEventListener('storage', listener)
        window.removeEventListener(changed, listener)
    }
}

export function useSceneQuality() {
    const preference = useSyncExternalStore(subscribe, read, () => 'balanced' as const)
    const automatic = useSyncExternalStore(subscribe, current, () => 'balanced' as const)
    const quality = preference === 'auto' ? automatic : preference
    const setQuality = (value: QualityPreference) => {
        effective = 'balanced'
        localStorage.setItem(key, value)
        window.dispatchEvent(new Event(changed))
    }
    return [quality, setQuality, preference] as const
}
