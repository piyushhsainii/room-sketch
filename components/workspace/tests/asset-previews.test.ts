import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FURNITURE_CATALOG, OPENING_VARIANT_LABELS } from '../lib/constants'
import { getPreviewUrl } from '../mesh/furniture-model-registry'
import { LIGHT_FIXTURE_LABELS } from '../lights-constant'
import { OUTDOOR_OBJECT_LABELS } from '../lib/outdoor-constants'
import { STAIRS_LABELS } from '../lib/stairs-constants'
import { furnitureVariants } from '../lib/furniture-variants'
import { REFERENCE_FURNITURE } from '../lib/reference-furniture-info'
import collection from '../lib/sofas.json'
import studio from '../lib/studio.json'
import { getFurnitureFootprintFor } from '../lib/furniture-constants'
import { resolvedFurnitureHeight } from '../lib/furniture-dimensions'

test.each(Object.entries(studio))('%s has an editor entry at its authored dimensions', (id, design) => {
    const item = { id, type: id as keyof typeof studio, x: 0, z: 0, scale: 1, rotation: 0 }
    expect(FURNITURE_CATALOG.filter(entry => entry.type === id)).toHaveLength(1)
    expect(getFurnitureFootprintFor(item)).toMatchObject({ w: design.width, d: design.depth })
    expect(resolvedFurnitureHeight(item)).toBeCloseTo(design.height)
    expect(readFileSync(join(process.cwd(), 'public', design.url)).toString('ascii', 0, 4)).toBe('glTF')
})

test('each studio sofa has a matching, placeable armchair', () => {
    for (const [id, sofa] of Object.entries(collection)) {
        if (!id.startsWith('sofa_')) continue
        const key = id.replace(/^sofa_/, 'armchair_')
        const chair = collection[key as keyof typeof collection]
        expect(chair).toMatchObject({ finish: sofa.finish, seat: sofa.seat, height: sofa.height, depth: sofa.depth })
        expect(chair.width).toBeLessThan(sofa.width)
        expect(FURNITURE_CATALOG.some(item => item.type === key)).toBe(true)
        expect(readFileSync(join(process.cwd(), 'public', chair.url)).toString('ascii', 0, 4)).toBe('glTF')
    }
})

test('all object pickers have generated WebP thumbnails', () => {
    const images = FURNITURE_CATALOG.map(item => getPreviewUrl(item.type))
    for (const [group, labels] of Object.entries({
        Lighting: LIGHT_FIXTURE_LABELS, Outdoor: OUTDOOR_OBJECT_LABELS,
        Architecture: { ...OPENING_VARIANT_LABELS, ...STAIRS_LABELS },
    })) {
        for (const id of Object.keys(labels)) images.push('/previews/studio/' + group + '-' + id + '.webp')
    }
    for (const url of images) {
        expect(url).toBeDefined()
        const data = readFileSync(join(process.cwd(), 'public', url!))
        expect(data.toString('ascii', 8, 12)).toBe('WEBP')
    }
})

test.each(furnitureVariants)('$type appears once in the editor and has its own template', ({ type, category }) => {
    expect(FURNITURE_CATALOG.filter(item => item.type === type && item.category === category)).toHaveLength(1)
    expect(REFERENCE_FURNITURE.has(type)).toBe(true)
})
