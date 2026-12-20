import { fitPlan } from '../lib/plan-camera'
import { toCanvas, toWorld } from '@/lib/helpers'

test.each([-100, -10, 0, 10, 100])('shared framing matches the renderer at origin %i', x => {
    const { zoom, pan } = fitPlan([{ x, z: -5 }, { x: x + 10, z: -1 }], 1080, 720)
    expect(toCanvas(x, pan.x, zoom)).toBeCloseTo(40)
    expect(toCanvas(x + 10, pan.x, zoom)).toBeCloseTo(1040)
    expect(toCanvas(-3, pan.y, zoom)).toBeCloseTo(360)
    expect(toWorld(540, pan.x, zoom)).toBeCloseTo(x + 5)
})

test.each([[390, 760], [900, 300], [42, 60]])('fits irregular extents after resize to %i by %i', (w, h) => {
    const points = [{ x: 18, z: -4 }, { x: 8, z: -12 }, { x: 4, z: 14 }, { x: -6, z: 0 }]
    const { zoom, pan } = fitPlan(points, w, h)
    for (const { x, z } of points) {
        expect(Math.abs(toCanvas(x, pan.x, zoom) - w / 2)).toBeLessThan(w / 2)
        expect(Math.abs(toCanvas(z, pan.y, zoom) - h / 2)).toBeLessThan(h / 2)
    }
})

test('empty plans and isolated line nodes retain a finite camera', () => {
    expect(fitPlan([], 100, 100).zoom).toBe(1)
    const { zoom, pan } = fitPlan([{ x: -7, z: 4 }], 600, 400)
    expect(toCanvas(-7, pan.x, zoom)).toBeCloseTo(300)
    expect(toCanvas(4, pan.y, zoom)).toBeCloseTo(200)
})
