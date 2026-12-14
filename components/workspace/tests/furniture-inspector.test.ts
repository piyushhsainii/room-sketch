import { getPreviewUrl } from '../mesh/furniture-model-registry'
import { existsSync } from 'node:fs'
import { FURNITURE_CATALOG } from '../lib/constants'
import { getMaterialsFor } from '../texture/universalMaterials'

test('every replacement has a studio preview', () => {
    const types = FURNITURE_CATALOG.map(entry => entry.type)
    expect(types.filter(type => !existsSync('public' + (getPreviewUrl(type) ?? '/previews/studio/Furniture-' + type + '.webp')))).toEqual([])
    expect(new Set(types).size).toBe(types.length)
})

test('the default color finish is available to furniture renderers', () => {
    expect(getMaterialsFor('furniture').some(material => material.id === 'paint')).toBe(true)
})
