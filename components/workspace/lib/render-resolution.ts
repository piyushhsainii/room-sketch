import type { SceneQuality } from '../hooks/useSceneQuality'

/** Bound full-building pixel work on high-DPI displays, independently of
 * lighting/geometry counts. Single-floor quality keeps the user's full range. */
export function renderResolution(quality: SceneQuality, multipleFloors: boolean): number | [number, number] {
    if (quality === 'performance') return 1
    if (multipleFloors) return quality === 'high' ? [1, 1.5] : 1
    return quality === 'high' ? [1, 2] : [1, 1.5]
}
