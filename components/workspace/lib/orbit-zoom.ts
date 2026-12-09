export type ZoomMotion = { value: number; target: number; velocity: number; direction: number }
const RESPONSE = 32
const TOLERANCE = .0001
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Normalize mouse wheels, precision trackpads and browser pinch-wheel events to pixels. */
export function zoomWheelPixels(delta: number, mode: number, height: number): number {
    if (!Number.isFinite(delta)) return 0
    return clamp(delta * (mode === 1 ? 16 : mode === 2 ? Math.max(1, height) : 1), -240, 240)
}

export function targetOrbitZoom(previous: ZoomMotion | null, distance: number, pixels: number,
    minDistance: number, maxDistance: number, speed = 1): ZoomMotion {
    const min = Math.log(Math.max(.001, minDistance)), max = Math.log(Math.max(.001, minDistance, maxDistance))
    const value = Math.log(clamp(distance, Math.exp(min), Math.exp(max)))
    const direction = Math.sign(pixels)
    const continuing = previous && previous.direction === direction
    // Rebase on reversal and bound queued travel so a scroll burst never produces a long glide.
    const base = continuing ? previous.target : value
    const target = clamp(clamp(base + pixels * .0012 * speed, value - .55, value + .55), min, max)
    return { value, target, velocity: continuing ? previous.velocity : 0, direction }
}

/** Exact critically damped spring in log-distance: responsive at any scale or frame rate. */
export function stepOrbitZoom(motion: ZoomMotion, seconds: number): { motion: ZoomMotion; distance: number; done: boolean } {
    const dt = Math.max(0, seconds)
    const offset = motion.value - motion.target
    const c = motion.velocity + RESPONSE * offset
    const decay = Math.exp(-RESPONSE * dt)
    const value = motion.target + (offset + c * dt) * decay
    const velocity = (motion.velocity - RESPONSE * c * dt) * decay
    const done = Math.abs(value - motion.target) < TOLERANCE && Math.abs(velocity) < TOLERANCE * RESPONSE
    const next = { ...motion, value: done ? motion.target : value, velocity: done ? 0 : velocity }
    return { motion: next, distance: Math.exp(next.value), done }
}
