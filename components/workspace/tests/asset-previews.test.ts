import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FURNITURE_CATALOG, OPENING_VARIANT_LABELS } from '../lib/constants'
import { getPreviewUrl } from '../mesh/furniture-model-registry'
import { LIGHT_FIXTURE_LABELS } from '../lights-constant'
import { OUTDOOR_OBJECT_LABELS } from '../lib/outdoor-constants'
import { STAIRS_LABELS } from '../lib/stairs-constants'
import { furnitureVariants } from '../lib/furniture-variants'
import { REFERENCE_FURNITURE } from '../lib/reference-furniture-info'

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
