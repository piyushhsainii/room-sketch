import type { SceneQuality } from '../hooks/useSceneQuality'

const tiers: SceneQuality[] = ['performance', 'balanced', 'high']

/** Samples only consecutive navigation frames. Idle gaps and shader warm-up
 * cannot trigger an upgrade. Commit changes after pointer release. */
export function qualityController() {
    let previous = 0, elapsed = 0, slow = 0, fast = 0, holdUntil = 0
    let pending: SceneQuality | undefined
    const samples: number[] = []

    return (now: number, moving: boolean, quality: SceneQuality, target: number, locked: boolean) => {
        const interval = now - previous
        previous = now
        if (!moving || interval > 250 || interval <= 0) {
            if (!locked && pending && !moving) {
                const next = pending
                pending = undefined
                holdUntil = now + 5000
                slow = fast = elapsed = samples.length = 0
                return next
            }
            return
        }
        if (now < holdUntil || pending) return
        samples.push(interval)
        elapsed += interval
        if (elapsed < 2000) return
        samples.sort((a,b) => a-b)
        const p95 = samples[Math.ceil(samples.length * .95) - 1]
        slow = p95 > target * 1.08 ? slow + 1 : 0
        fast = p95 < target * .75 ? fast + 1 : 0
        elapsed = samples.length = 0
        const level = tiers.indexOf(quality)
        if (slow >= 2) pending = tiers[level - 1]
        if (fast >= 5) pending = tiers[level + 1]
    }
}
