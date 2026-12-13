import { MeshStandardMaterial, Texture } from 'three'
import { acquireSceneMaterial, releaseSceneMaterial } from '../lib/scene-material-cache'
import { sharedFurnitureTexture, retainFurnitureTextures } from '../lib/furniture-texture-library'
import { furnitureModelUrl } from '../lib/furniture-quality'
import { distanceDetail } from '../lib/use-furniture-detail'
import { FURNITURE_MODELS } from '../mesh/furniture-model-registry'
import { readFileSync } from 'node:fs'
import studio from '../lib/studio.json'
import sofas from '../lib/sofas.json'

test('distance thresholds scale with furniture size and have hysteresis', () => {
    expect(distanceDetail(5, 1, 1)).toBe(0)
    expect(distanceDetail(6.5, 1, 0)).toBe(0)
    expect(distanceDetail(6.5, 1, 1)).toBe(1)
    expect(distanceDetail(17, 1, 1)).toBe(2)
    expect(distanceDetail(15, 1, 2)).toBe(2)
    expect(distanceDetail(15, 1, 1)).toBe(1)
    expect(distanceDetail(12, 3, 1)).toBe(0)
})

test('matching finishes in separate models are pooled without contaminating different colors', () => {
    const renderer = {}
    const get = (color: number) => {
        const source = new MeshStandardMaterial({color})
        source.name = 'Oak'
        return acquireSceneMaterial(renderer, source, 'original', () => source.clone())
    }
    const a = get(0x332211), b = get(0x332211), c = get(0x224488)
    expect(a).toBe(b)
    expect(a).not.toBe(c)
    ;[a,b,c].forEach(releaseSceneMaterial)
})

test('sampler roles are isolated and shared textures survive partial unmounts', () => {
    const source = new Texture()
    const a = sharedFurnitureTexture(source, 'map', 1, 1, false)
    const b = sharedFurnitureTexture(source, 'map', 1, 1, false)
    expect(a).toBe(b)
    expect(sharedFurnitureTexture(source, 'normalMap', 1, 1, false)).not.toBe(a)
    const dispose = jest.spyOn(a, 'dispose')
    const first = retainFurnitureTextures([a]), second = retainFurnitureTextures([b])
    first()
    expect(dispose).not.toHaveBeenCalled()
    second()
    expect(dispose).toHaveBeenCalledTimes(1)
})

test('all Blender models have three selectable geometry levels', () => {
    expect(furnitureModelUrl('/legacy.glb', 'balanced')).toBe('/legacy.glb')
    for (const id of Object.keys({...studio, ...sofas})) {
        const model = FURNITURE_MODELS[id]!
        expect(model.hasLevels).toBe(true)
        const counts = (['performance','balanced','high'] as const).map(quality => {
            const file = readFileSync('public' + furnitureModelUrl(model.url, quality, model.hasLevels))
            expect(file.readUInt32LE(8)).toEqual(file.length)
            const gltf = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)))
            let count = 0
            for (const mesh of gltf.meshes) for (const primitive of mesh.primitives) {
                count += gltf.accessors[primitive.indices].count
            }
            return count
        })
        expect(counts[0]).toBeGreaterThan(0)
        expect(counts[0]).toBeLessThanOrEqual(counts[1])
        expect(counts[1]).toBeLessThanOrEqual(counts[2])
    }
})
