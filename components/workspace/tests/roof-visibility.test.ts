import { DEFAULT_FP } from '../lib/constants'
import type { Floor, RoofConfig } from '../lib/floor-data'
import { buildRoofFaces } from '../lib/roof-geometry'
import { isFloorRoofVisible, setFloorRoofVisibility, setRoofVisibility } from '../lib/roof-settings'
import { roofConfigSchema } from '../lib/roof-schema'
import { deleteDocumentFloor } from '../lib/project-document'
import { repairArchitecture } from '../lib/architecture-review'

const floors: Floor[] = [0, 1].map((order) => ({ id: String(order), label: String(order), order, elevation: order * 2.7, visible: true,
    state: { ...structuredClone(DEFAULT_FP), rooms: [{ id: String(order), label: 'Room', x: order, z: order, width: order ? 4 : 8, depth: order ? 4 : 6 }] } }))
const roof: RoofConfig = { type: 'gable', visible: true, overhang: 0 }
const area = (points: [number, number, number][]) => Math.abs(points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length]; return sum + p[0] * q[2] - q[0] * p[2]
}, 0)) / 2

test.each([false, true])('floor toggles independently hide automatic / explicit roofs (sections=%s)', explicit => {
    const configured = explicit ? { ...roof, sections: floors.map(f => ({ id: f.id, floorId: f.id, type: 'gable' as const,
        x: f.state.rooms[0].x, z: f.state.rooms[0].z, width: f.state.rooms[0].width, depth: f.state.rooms[0].depth })) } : roof
    const next = setFloorRoofVisibility(configured, '1', false, ['0', '1'])
    const faces = buildRoofFaces(next, floors)
    expect(new Set(faces.map(face => face.floorId))).toEqual(new Set(['0']))
    expect(faces.filter(f => f.kind === 'surface').reduce((sum, f) => sum + area(f.points), 0)).toBeCloseTo(48 - 16)
    expect(configured.floorVisibility).toBeUndefined()
    expect(buildRoofFaces(setFloorRoofVisibility(next, '1', true, ['0', '1']), floors).some(f => f.floorId === '1')).toBe(true)
})
test('master visibility preserves floor choices and enabling one floor does not enable others', () => {
    const selected = setFloorRoofVisibility(roof, '0', false, ['0', '1'])
    const off = setRoofVisibility(selected, false, ['0', '1'])
    expect(buildRoofFaces(off, floors)).toEqual([])
    const restored = setRoofVisibility(off, true, ['0', '1'])
    expect(isFloorRoofVisible(restored, '0')).toBe(false)
    expect(isFloorRoofVisible(restored, '1')).toBe(true)
    const one = setFloorRoofVisibility(off, '0', true, ['0', '1'])
    expect(isFloorRoofVisible(one, '0')).toBe(true)
    expect(isFloorRoofVisible(one, '1')).toBe(false)
})
test('saved visibility round-trips, deleted floors are pruned, and intentional hiding is not repaired', () => {
    const hidden = setRoofVisibility(roof, false, ['0', '1'])
    expect(roofConfigSchema.parse(JSON.parse(JSON.stringify(hidden)))).toEqual(hidden)
    const plan = { floors, roof: hidden, activeFloorId: '0', viewMode: 'stacked-full' as const, showUnderlay: false }
    expect(deleteDocumentFloor(plan, '1').roof.floorVisibility).toEqual({ '0': true })
    expect(repairArchitecture(plan).repaired).toEqual([])
    expect(repairArchitecture(plan).plan.roof.visible).toBe(false)
    expect(roofConfigSchema.safeParse({ ...roof, floorVisibility: { '0': 'off' } }).success).toBe(false)
})
