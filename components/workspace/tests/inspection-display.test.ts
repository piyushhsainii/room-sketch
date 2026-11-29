import { MeshPhysicalMaterial, Texture } from 'three'
import { DEFAULT_FP } from '../lib/constants'
import type { Floor } from '../lib/floor-data'
import { getFloorViewCandidates, getInspectionFloors, getPreviewFloors } from '../lib/floor-view'
import { removeSurfaceMaps } from '../texture/scene-textures'

const floors: Floor[] = ['ground', 'upper', 'loft'].map((id, order) => ({
    id, order, label: id, elevation: order * 3, visible: true, state: DEFAULT_FP,
}))

test('single-floor inspection follows the active floor even after stacked visibility overrides', () => {
    for (const active of floors) {
        const choices = getFloorViewCandidates(floors, active, 'single')
        expect(choices).toEqual([active])
        expect(getInspectionFloors(choices, active, true, { [active.id]: false, loft: true }))
            .toEqual(getPreviewFloors(floors, active, 'single'))
    }
})

test('stacked inspection excludes higher floors and still allows isolating the active floor', () => {
    const [ground, upper, loft] = floors
    const stacked = getFloorViewCandidates(floors, upper, 'stacked')
    expect(getInspectionFloors(stacked, upper, false, { loft: true })).toEqual([ground, upper])
    expect(getInspectionFloors(stacked, upper, true, {})).toEqual([upper])
    expect(getInspectionFloors(stacked, upper, false, { ground: false, upper: false })).toEqual([upper])
    expect(getInspectionFloors(getFloorViewCandidates(floors, upper, 'stacked-full'), upper, false, {}))
        .toEqual([ground, upper, loft])
})

test('texture display can clear model surface maps without modifying cached assets or reflections', () => {
    const map = new Texture()
    const normalMap = new Texture()
    const clearcoatRoughnessMap = new Texture()
    const envMap = new Texture()
    const source = new MeshPhysicalMaterial({ map, normalMap, clearcoatRoughnessMap, envMap, color: '#345678' })
    const flat = source.clone()
    removeSurfaceMaps(flat)
    expect(flat).toMatchObject({ map: null, normalMap: null, clearcoatRoughnessMap: null })
    expect(flat.envMap).toBe(envMap)
    expect(flat.color.equals(source.color)).toBe(true)
    expect(source).toMatchObject({ map, normalMap, clearcoatRoughnessMap })
})
