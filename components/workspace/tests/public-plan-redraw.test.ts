import { drawPublicPlanFrame } from '../../dashboard/PublicFloorPlan2d'
import { DEFAULT_FP } from '../lib/constants'

test('shared plan zoom and pan replace the previous grid and labels on the same canvas', () => {
    const canvas = { width: 850, height: 620 }
    const labels: string[] = []
    const clearRect = jest.fn(() => { labels.length = 0 })
    const stroke = jest.fn()
    const ctx = new Proxy({
        canvas, clearRect, stroke,
        measureText: (text: string) => ({ width: text.length * 6 }),
        fillText: (text: string) => labels.push(text),
    }, {
        get: (target, key) => Reflect.get(target, key) ?? (() => undefined),
    }) as unknown as CanvasRenderingContext2D
    const room = { id: 'study', label: 'Study', x: 0, z: 0, width: 4, depth: 3 }
    const fp = { ...structuredClone(DEFAULT_FP), rooms: [room] }

    for (const [zoom, x] of [[1, 100], [1.12, 80], [0.8, 140], [0.8, 200]]) {
        stroke.mockClear()
        clearRect.mockClear()
        drawPublicPlanFrame(ctx, fp, 'select', null, [], null, null, [], zoom, { x, y: 80 },
            null, null, new Set(), [], new Map(), new Map(), new Map(), null, new Map(),
            new Map([[room.id, room]]))
        expect(labels.filter(text => text === 'Study')).toHaveLength(1)
        expect(clearRect).toHaveBeenCalledWith(0, 0, canvas.width, canvas.height)
        expect(clearRect.mock.invocationCallOrder[0]).toBeLessThan(stroke.mock.invocationCallOrder[0])
    }
})
