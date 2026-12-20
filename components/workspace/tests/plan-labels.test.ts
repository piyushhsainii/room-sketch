import { DEFAULT_FP } from '../lib/constants'
import { draw2D } from '../2dDraw'

function labels(zoom: number, selected: string[] = [], visible = true) {
    const text: string[] = []
    const ctx = new Proxy({
        canvas: { width: 800, height: 600 },
        measureText: (value: string) => ({ width: value.length * 6 }),
        fillText: (value: string) => text.push(value),
    }, {
        get: (target, key) => Reflect.get(target, key) ?? (() => undefined),
    }) as unknown as CanvasRenderingContext2D
    const fp = { ...structuredClone(DEFAULT_FP), rooms: [
        { id: 'a', label: 'Kitchen', x: 0, z: 0, width: 4, depth: 3 },
        { id: 'b', label: 'Study', x: 4, z: 0, width: 4, depth: 3 },
    ] }
    draw2D(ctx, fp, 'select', null, selected, null, null, [], zoom, { x: 100, y: 100 },
        null, null, new Set(), [], new Map(), new Map(), new Map(), null, new Map(),
        new Map(fp.rooms.map(room => [room.id, room])), true, visible, 'detailed')
    return text
}

test('small rooms retain names while focused rooms keep dimensions and first label priority', () => {
    expect(labels(0.4)).toEqual(['Kitchen', 'Study'])
    expect(labels(0.4, ['b'])).toEqual(['Study', 'Kitchen', '4.00 m × 3.00 m'])
    expect(labels(1)).toEqual(['Kitchen', 'Study', '4.00 m × 3.00 m', '4.00 m × 3.00 m'])
    expect(labels(1, ['b'], false)).toEqual([])
})
