import { NoColorSpace, SRGBColorSpace } from 'three'
import { bathFinish } from '../texture/bath-finish'

test('bath finishes reuse maps and keep roughness separate from albedo', () => {
    expect(bathFinish('stone').colorSpace).toBe(SRGBColorSpace)
    for (const kind of ['brass','ceramic','metal','steel'] as const) {
        const map = bathFinish(kind)
        expect(map).toBe(bathFinish(kind))
        expect(map.colorSpace).toBe(NoColorSpace)
        const values = Array.from(map.image.data!).filter((_,i)=>i%4===1)
        expect(Math.min(...values)).toBeGreaterThan(0)
        expect(Math.max(...values)).toBeLessThan(100)
        expect(new Set(values).size).toBeGreaterThan(5)
    }
})
