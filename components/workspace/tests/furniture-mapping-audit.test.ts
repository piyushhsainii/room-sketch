import { existsSync, readFileSync } from 'node:fs'
import { FURNITURE_CATALOG } from '../lib/constants'
import { FURNITURE_MODELS } from '../mesh/furniture-model-registry'
import { REFERENCE_FURNITURE } from '../lib/reference-furniture-info'
import { isCustomAsset, resolveFurnitureParts } from '../lib/custom-furniture'
import { furnitureFinishSlots } from '../lib/furniture-surface'
import { getMaterialsFor } from '../texture/universalMaterials'

test('every furniture finish has its local images', () => {
    for (const material of getMaterialsFor('furniture')) {
        for (const url of [material.textureUrl, material.normalMapUrl, material.roughnessMapUrl]) {
            if (url) expect(existsSync('public' + url)).toBe(true)
        }
    }
})

test('catalog GLBs and custom models expose a target for hard and soft finishes', () => {
    const missing: string[] = []
    for (const { type } of FURNITURE_CATALOG) {
        if (isCustomAsset(type)) {
            const parts = resolveFurnitureParts(type, [1, 1, 1])
            if (!parts.some(p => p.alpha === 1 && !p.glow)) missing.push(type)
            continue
        }
        const def = FURNITURE_MODELS[type]
        if (!def || REFERENCE_FURNITURE.has(type) || type === 'lamp') continue
        const file = readFileSync('public' + def.url)
        const model = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)))
        const names = model.materials.map((m: { name?: string }) => m.name ?? '')
        for (const category of ['wood', 'leather']) {
            if (!furnitureFinishSlots(names, def.materialSlots, category).size) missing.push(type)
        }
    }
    expect(missing).toEqual([])
})

test('fabric falls back to the body without covering glass or hardware', () => {
    expect([...furnitureFinishSlots(['Walnut', 'Brass', 'Glass'], [], 'fabric')]).toEqual(['Walnut'])
    expect([...furnitureFinishSlots(['steel', 'glass'], [], 'fabric')]).toEqual(['steel'])
    expect([...furnitureFinishSlots(['upholstery.004', 'metal.004'], ['upholstery'], 'fabric')]).toEqual(['upholstery.004'])
})
