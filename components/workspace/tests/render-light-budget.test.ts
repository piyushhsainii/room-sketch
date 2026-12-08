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
    const counts = source.map(floor => floor.state.lights.filter(l => ids.has(l.id)).length)
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1)
    expect([...resolveRealLightIds([...source].reverse(), 'floor-1', 'balanced')]).toEqual([...ids])
})

test('power changes retain bounded slots while unresolved anchors are excluded', () => {
    const source = floors(1)
    source[0].state.lights[1] = { ...source[0].state.lights[1], roomId: 'missing', wall: 'north' }
    const before = resolveRealLightIds(source, 'floor-0', 'balanced')
    source[0].state.lights[0].intensity = 0
    source[0].state.lights[2].enabled = false
    const ids = resolveRealLightIds(source, 'floor-0', 'balanced')
    expect(ids).toEqual(before)
    expect(ids.has('0-light-0')).toBe(true)
    expect(ids.has('0-light-2')).toBe(true)
    expect(ids.has('0-light-1')).toBe(false)
    expect(ids.size).toBe(REAL_LIGHT_LIMITS.balanced)
})

test('a full building cannot multiply pixel work by four on a retina screen', () => {
    expect(renderResolution('balanced', true)).toBe(1)
    expect(renderResolution('high', true)).toEqual([1, 1.5])
    expect(renderResolution('high', false)).toEqual([1, 2])
    expect(renderResolution('performance', true)).toBe(1)
})

test('decorative fixtures cannot exhaust the budget before general illumination', () => {
    const source = floors(1)
    source[0].state.rooms = [{ id: 'room', label: 'Room', x: 0, z: 0, width: 40, depth: 8 }]
    source[0].state.lights.slice(0, 20).forEach(light => { light.type = 'floor_lamp' })
    const ids = resolveRealLightIds(source, 'floor-0', 'performance')
    expect([...ids].slice(0, REAL_LIGHT_LIMITS.performance)).toEqual(Array.from({ length: REAL_LIGHT_LIMITS.performance }, (_, i) => `0-light-${20 + i}`))
})

test('rooms, garden and coves receive illumination even after a long garage fixture list', () => {
    const source = floors(1), fp = source[0].state
    fp.rooms = [
        { id: 'garage', label: 'Garage', x: 0, z: 0, width: 40, depth: 8 },
        { id: 'lounge', label: 'Lounge', x: 0, z: 10, width: 8, depth: 8 },
    ]
    const fixture = fp.lights[0]
    fp.lights.push(
        { ...fixture, id: 'lounge', x: 4, z: 14 },
        { ...fixture, id: 'garden', type: 'outdoor_bollard', x: 4, z: 25 },
        { ...fixture, id: 'cove', type: 'shelf_strip', x: 4, z: 10.2, mode: 'static' },
    )
    const ids = resolveRealLightIds(source, 'floor-0', 'performance')
    expect(ids.has('lounge')).toBe(true)
    expect(ids.has('garden')).toBe(true)
    expect(ids.has('cove')).toBe(true)
    expect(ids.size).toBeLessThanOrEqual(REAL_LIGHT_LIMITS.performance)
})

test('a furnished mansion stays bounded while prioritizing coverage over duplicate fixtures', () => {
    const source = floors(1), fp = source[0].state, fixture = fp.lights[0]
    fp.rooms = Array.from({ length: 36 }, (_, i) => ({
        id: `room-${i}`, label: 'Room', x: i % 6 * 10, z: Math.floor(i / 6) * 10, width: 8, depth: 8,
    }))
    fp.lights = fp.rooms.flatMap((room, i) => Array.from({ length: 4 }, (_, j) => ({
        ...fixture, id: `room-${i}-light-${j}`, x: room.x + 2 + j % 2 * 4, z: room.z + 2 + Math.floor(j / 2) * 4,
    })))
    fp.lights.push(...Array.from({ length: 10 }, (_, i) => ({
        ...fixture, id: `garden-${i}`, type: 'outdoor_bollard' as const, x: 80 + i * 9, z: 2,
    })), ...fp.rooms.slice(0, 16).map((room, i) => ({
        ...fixture, id: `cove-${i}`, type: 'shelf_strip' as const, x: room.x + .2, z: room.z + 4,
    })))
    const ids = resolveRealLightIds(source, 'floor-0', 'balanced')
    expect([...ids].filter(id => id.startsWith('room-')).every(id => id.endsWith('-light-0'))).toBe(true)
    expect([...ids].some(id => id.startsWith('garden-'))).toBe(true)
    expect([...ids].some(id => id.startsWith('cove-'))).toBe(true)
    expect(ids.size).toBe(REAL_LIGHT_LIMITS.balanced)
})
