import { DEFAULT_FP } from '../lib/constants'
import type { Floor } from '../lib/floor-data'
import { REAL_LIGHT_LIMITS, resolveRealLightIds } from '../lib/render-light-budget'
import { renderResolution } from '../lib/render-resolution'

function floors(count: number): Floor[] {
    return Array.from({ length: count }, (_, i) => ({ id: 'floor-' + i, label: 'Floor', order: i, elevation: i * 3, visible: true,
        state: { ...structuredClone(DEFAULT_FP), lights: Array.from({ length: 30 }, (_, j) => ({
            id: i + '-light-' + j, type: 'ceiling_recessed', x: j, z: 2, intensity: 1, heightOffset: 2.5, color: '#FFFFFF', scale: 1, castShadow: false,
        })) } }))
}

test.each(['performance', 'balanced', 'high'] as const)('total lights stay bounded across 100 floors at %s quality', quality => {
    const source = floors(100), before = structuredClone(source)
    const ids = resolveRealLightIds(source, 'floor-90', quality)
    expect(ids.size).toBe(REAL_LIGHT_LIMITS[quality])
    expect(ids.has('90-light-0')).toBe(true)
    expect(source).toEqual(before)
})

test('a full floor cannot consume every light slot and darken the other floors', () => {
    const source = floors(3), ids = resolveRealLightIds(source, 'floor-1', 'balanced')
    expect(source.map(floor => floor.state.lights.filter(l => ids.has(l.id)).length)).toEqual([4, 4, 4])
    expect([...resolveRealLightIds([...source].reverse(), 'floor-1', 'balanced')]).toEqual([...ids])
})

test('disabled lights and unresolved anchors do not consume illumination slots', () => {
    const source = floors(1)
    source[0].state.lights[0].intensity = 0
    source[0].state.lights[1] = { ...source[0].state.lights[1], roomId: 'missing', wall: 'north' }
    const ids = resolveRealLightIds(source, 'floor-0', 'balanced')
    expect(ids.has('0-light-0')).toBe(false)
    expect(ids.has('0-light-1')).toBe(false)
    expect(ids.size).toBe(12)
})

test('a full building cannot multiply pixel work by four on a retina screen', () => {
    expect(renderResolution('balanced', true)).toBe(1)
    expect(renderResolution('high', true)).toEqual([1, 1.5])
    expect(renderResolution('high', false)).toEqual([1, 2])
    expect(renderResolution('performance', true)).toBe(1)
})

test('decorative fixtures cannot exhaust the budget before general illumination', () => {
    const source = floors(1)
    source[0].state.lights.slice(0, 20).forEach(light => { light.type = 'floor_lamp' })
    const ids = resolveRealLightIds(source, 'floor-0', 'performance')
    expect([...ids]).toEqual(['0-light-20', '0-light-21', '0-light-22', '0-light-23'])
})
