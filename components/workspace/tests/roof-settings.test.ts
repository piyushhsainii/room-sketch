import { DEFAULT_FP } from '../lib/constants'
import type { Floor, RoofConfig } from '../lib/floor-data'
import { updateRoofSettings } from '../lib/roof-settings'
import { buildRoofFaces } from '../lib/roof-geometry'

const floor: Floor = { id: 'ground', label: 'Ground', visible: true, elevation: 0, order: 0, state: { ...structuredClone(DEFAULT_FP),
    rooms: [{ id: 'room', label: 'Room', x: 0, z: 0, width: 8, depth: 6 }] } }
const roof: RoofConfig = { type: 'gable', visible: true, pitch: 36, sections: [
    { id: 'a', floorId: 'ground', x: 0, z: 0, width: 4, depth: 6, type: 'gable', pitch: 40 },
    { id: 'b', floorId: 'ground', x: 4, z: 0, width: 4, depth: 6, type: 'gable', pitch: 30 },
] }
test('whole-roof edits replace section overrides and change the generated roof', () => {
    const before = buildRoofFaces(roof, [floor]), next = updateRoofSettings(roof, 'building', { type: 'shed', pitch: 20 })
    expect(next.sections?.every(s => s.type === 'shed' && s.pitch === 20)).toBe(true)
    expect(buildRoofFaces(next, [floor])).not.toEqual(before)
    expect(roof.sections?.[0].pitch).toBe(40)
})
test('section edits preserve other sections and global settings', () => {
    const next = updateRoofSettings(roof, 'a', { color: '#112233', pitch: 15 })
    expect(next.pitch).toBe(36)
    expect(next.sections?.[1]).toEqual(roof.sections?.[1])
    expect(next.sections?.[0]).toMatchObject({ color: '#112233', pitch: 15, floorId: 'ground', width: 4 })
})
test('a section can be re-enabled after choosing no roof', () => {
    const hidden = updateRoofSettings(roof, 'building', { type: 'none' })
    const next = updateRoofSettings(hidden, 'a', { type: 'gable' })
    expect(next.type).toBe('gable')
    expect(next.sections?.[1].type).toBe('none')
    expect(buildRoofFaces(next, [floor]).length).toBeGreaterThan(0)
})
