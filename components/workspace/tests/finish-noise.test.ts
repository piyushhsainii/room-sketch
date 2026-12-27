import { furnitureGrain, oakRoughness } from '../lib/furniture-surface'
import { finishNoise } from '../texture/finish-noise'
import { subwayMaps } from '../texture/subway-maps'
import { subwayTiles } from '../texture/subway-catalog'

test('baked noise repeats smoothly across both seams and regenerates identically', () => {
    const row = finishNoise(128, 9, 8, 12345)
    const first = row(0).slice()
    expect(row(128)).toEqual(first)
    expect(finishNoise(128, 9, 8, 12345)(0)).toEqual(first)
    expect(Math.abs(first[127] - first[0])).toBeLessThan(.04)
    expect(Math.max(...row(127).map((v, i) => Math.abs(first[i] - v)))).toBeLessThan(.04)
})

test('glaze and grout vary within a single tile while maintaining distinct finishes', () => {
    const tile = subwayTiles.get('tile-subway-emerald-gloss-staggered-200')!
    const maps = subwayMaps(tile, 1, 1, 0, 0)
    const { data, width } = maps.roughnessMap.image
    const values = (x: number) => Array.from({ length: 100 }, (_, y) => data![4 * ((y + 12) * width + x) + 1])
    const glaze = values(112), grout = values(0)
    expect(Math.max(...glaze) - Math.min(...glaze)).toBeGreaterThan(8)
    expect(Math.max(...glaze)).toBeLessThan(65)
    expect(Math.min(...grout)).toBeGreaterThan(200)
    expect(new Set(grout).size).toBeGreaterThan(8)
    Object.values(maps).forEach(map => map.dispose())
})

test('fabric fibers vary beyond a two-tone weave and oak pores match roughness', () => {
    const fabric = furnitureGrain('upholstery')
    expect(new Set(fabric.image.data!.filter((_, i) => i % 4 === 0)).size).toBeGreaterThan(8)
    const wood = furnitureGrain('wood').image.data!
    const roughness = oakRoughness().image.data!
    for (let i = 0; i < wood.length; i += 4 * 257) {
        expect(roughness[i + 1]).toBe(122 + 238 - wood[i])
    }
})
