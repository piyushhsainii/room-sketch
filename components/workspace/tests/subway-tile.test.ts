import { MeshStandardMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three'
import { MATERIAL_REGISTRY, WALL_MAT_DEFS } from '../lib/constants'
import { WallMat } from '../objects/wallmat'
import { getMaterialsFor } from '../texture/universalMaterials'
import { subwayId, subwayTiles } from '../texture/subway-catalog'
import { subwayMaps } from '../texture/subway-maps'

const id = 'tile-subway-emerald-gloss-staggered-200'
const tile = subwayTiles.get(id)!

test('finish presets preserve distinct grains and reflectance', () => {
    expect(MATERIAL_REGISTRY['wood-oak'].textureUrl).not.toBe(MATERIAL_REGISTRY['wood-walnut'].textureUrl)
    expect(MATERIAL_REGISTRY['marble-polished'].roughness).toBeLessThan(MATERIAL_REGISTRY['marble-honed'].roughness)
    expect(MATERIAL_REGISTRY['metal-brass'].metalness).toBe(1)
    expect(MATERIAL_REGISTRY['tile-ceramic'].metalness).toBe(0)
})

test('subway variants round-trip as wall material IDs with two tiles across one repeat', () => {
    const walls = getMaterialsFor('wall')
    expect(subwayTiles.size).toBe(48)
    for (const [key, option] of subwayTiles) {
        expect(subwayId(option)).toBe(key)
        expect(walls.some(m => m.id === key)).toBe(true)
        expect(WALL_MAT_DEFS[key].repeatScale * option.width / 1000).toBeCloseTo(0.5)
    }
})

test('glaze, beveled edges and grout use separate standard PBR channels', () => {
    const maps = subwayMaps(tile, 2, 3, 0, 0)
    const material = new MeshStandardMaterial(maps).clone()
    expect(material.map!.colorSpace).toBe(SRGBColorSpace)
    expect(material.normalMap!.colorSpace).toBe(NoColorSpace)
    expect(material.roughnessMap!.colorSpace).toBe(NoColorSpace)
    const { data, width } = maps.roughnessMap.image
    if (!data || !maps.normalMap.image.data) throw new Error('Missing generated pixels')
    const pixel = (x: number, y: number) => (y * width + x) * 4
    expect(data[pixel(0, 64)]).toBe(0)
    expect(data[pixel(128, 64)]).toBe(255)
    expect(data[pixel(0, 64) + 1]).toBeGreaterThan(200) // grout
    expect(data[pixel(128, 64) + 1]).toBeLessThan(60) // glaze
    expect(data[pixel(128, 192) + 1]).toBeGreaterThan(200) // staggered seam
    expect(maps.normalMap.image.data[pixel(2, 64)]).toBeLessThan(110)
    expect(maps.normalMap.image.data[pixel(253, 64)]).toBeGreaterThan(145)
    material.dispose()
})

test('cloned maps reuse sources but have independent transforms, even if another surface is disposed', () => {
    const first = subwayMaps(tile, 2, 3, 0, 0)
    const second = subwayMaps(tile, 1, 4, 0.7, 0.1)
    for (const name of ['map', 'normalMap', 'roughnessMap'] as const) {
        expect(first[name].source).toBe(second[name].source)
        expect(first[name].repeat.toArray()).toEqual([2, 3])
        first[name].dispose()
        expect(second[name].repeat.toArray()).toEqual([1, 4])
        expect(second[name].offset.toArray()).toEqual([0.7, 0.1])
        expect(second[name].wrapS).toBe(RepeatWrapping)
    }
})

test.each(['material-4', 'material-5'])('opening headers align on both sides of a wall (%s)', attach => {
    const panel = WallMat({ mat: id, attach, width: 1.17, height: 2.7 })
    const header = WallMat({ mat: id, attach, width: 1.63, height: 0.37, runStart: 1.17, runBottom: 2.33 })
    const a = panel.props as { repeatX: number; offsetX: number }
    const b = header.props as { repeatX: number; offsetX: number; offsetY: number }
    expect(b.offsetY).toBeCloseTo(2.33 * 2.5)
    if (attach === 'material-4') expect(a.offsetX + a.repeatX).toBeCloseTo(b.offsetX)
    else expect(b.offsetX + b.repeatX).toBeCloseTo(a.offsetX)
})
