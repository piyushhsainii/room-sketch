import { stepOrbitZoom, targetOrbitZoom, zoomWheelPixels } from '../lib/orbit-zoom'

test('wheel units normalize consistently and extreme deltas are bounded', () => {
    expect(zoomWheelPixels(3, 1, 800)).toBe(48)
    expect(zoomWheelPixels(48, 0, 800)).toBe(48)
    expect(zoomWheelPixels(1, 2, 800)).toBe(240)
    expect(zoomWheelPixels(-10000, 0, 800)).toBe(-240)
    expect(zoomWheelPixels(NaN, 0, 800)).toBe(0)
})

test.each([-100, 100])('a scroll eases in and out, settles promptly, and never overshoots: %s', pixels => {
    let motion = targetOrbitZoom(null, 10, pixels, 1, 100)
    const target = Math.exp(motion.target), samples = [10]
    let done = false
    for (let i = 0; i < 30 && !done; i++) {
        const step = stepOrbitZoom(motion, 1 / 60)
        motion = step.motion; samples.push(step.distance); done = step.done
        expect(step.distance).toBeGreaterThanOrEqual(Math.min(10, target))
        expect(step.distance).toBeLessThanOrEqual(Math.max(10, target))
    }
    expect(done).toBe(true)
    const travel = samples.slice(1).map((value, i) => Math.abs(value - samples[i]))
    expect(travel[1]).toBeGreaterThan(travel[0])
    expect(travel.at(-1)!).toBeLessThan(travel[1])
    expect(samples.at(-1)).toBe(target)
})

test('frame rate does not change the zoom trajectory', () => {
    const initial = targetOrbitZoom(null, 10, -100, 1, 100)
    const advance = (fps: number) => {
        let motion = initial
        for (let i = 0; i < fps / 5; i++) motion = stepOrbitZoom(motion, 1 / fps).motion
        return motion.value
    }
    expect(advance(30)).toBeCloseTo(advance(60), 10)
    expect(advance(60)).toBeCloseTo(advance(120), 10)
})

test('bursts respect distance limits and reversal responds from the current view', () => {
    let motion = targetOrbitZoom(null, 10, -240, 1, 100)
    for (let i = 0; i < 100; i++) motion = targetOrbitZoom(motion, 10, -240, 1, 100)
    expect(motion.target).toBeGreaterThanOrEqual(Math.log(10) - .55)
    const current = stepOrbitZoom(motion, .06)
    const reversed = targetOrbitZoom(current.motion, current.distance, 100, 1, 100)
    expect(reversed.velocity).toBe(0)
    expect(stepOrbitZoom(reversed, .016).distance).toBeGreaterThan(current.distance)
    expect(Math.exp(targetOrbitZoom(null, 1, -240, 1, 100).target)).toBe(1)
    expect(Math.exp(targetOrbitZoom(null, 100, 240, 1, 100).target)).toBeCloseTo(100)
})
