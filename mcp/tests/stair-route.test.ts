import { DEFAULT_FP } from '@/components/workspace/lib/constants'
import { checkRoute } from '../routes'

test('hall routes account for stair flights and require a clear strip beside them', () => {
    const fp = { ...structuredClone(DEFAULT_FP), rooms: [{ id: 'hall', label: 'Hall', x: 5, z: 0, width: 2, depth: 10 }],
        stairs: [{ id: 'stair', type: 'stairs-straight' as const, x: 5.4, z: 1, width: 1.2, depth: 3.8, rotation: 0 }] }
    const start = { x: 6.4, z: 8 }, end = { x: 6.4, z: .6 }
    expect(checkRoute(fp, start, end, .85).connected).toBe(false)
    fp.stairs[0] = { ...fp.stairs[0], x: 5.12, width: .85 }
    expect(checkRoute(fp, start, end, .85).connected).toBe(true)
    expect(checkRoute(fp, { x: 5.5, z: 2 }, end, .85).reason).toBe('endpoint_blocked')
})
