import { MeshStandardMaterial, NoColorSpace, SRGBColorSpace, Texture } from 'three'
import { applyFurnitureGlazing, applyFurnitureSurface, furnitureOverrideAllowed, furnitureSurface, furnitureTextureView, furnitureMaterialUrls, furnitureMaterialColor } from '../lib/furniture-surface'
import { MATERIAL_REGISTRY } from '../lib/constants'
import { UNIVERSAL_MATERIALS } from '../texture/universalMaterials'

test('every catalog material keeps its physical response and optional maps', () => {
    for (const material of UNIVERSAL_MATERIALS) {
        const source = MATERIAL_REGISTRY[material.id]
        expect(material).toMatchObject({ roughness: source.roughness, metalness: source.metalness,
            normalMapUrl: source.normalMapUrl, roughnessMapUrl: source.roughnessMapUrl, repeatScale: source.repeatScale })
    }
})

test('wood, fabric and metal respond differently without changing authored colors', () => {
    const materials = ['woodDark', 'carpetWhite', 'metalLight'].map(name => {
        const material = new MeshStandardMaterial({ color: '#987654' })
        const color = material.color.clone()
        applyFurnitureSurface(material, furnitureSurface(name)!, undefined, true)
        expect(material.color).toEqual(color)
        return material
    })
    expect(materials[0].roughness).toBeLessThan(materials[1].roughness)
    expect(materials[2].metalness).toBeGreaterThan(.8)
    expect(materials[0].metalness).toBe(0)
    expect(materials[1].metalness).toBe(0)
    expect(materials[0].normalMap).not.toBeNull()
    expect(materials[1].normalMap).not.toBeNull()
    expect(materials[2].normalMap).toBeNull()
})

test('glass, plants and emitters are protected from a whole-object material swap', () => {
    for (const name of ['glass', 'plant', 'lamp', 'mirror', 'emissive_bulb']) {
        expect(furnitureSurface(name)).toBeUndefined()
        expect(furnitureOverrideAllowed(name, [])).toBe(false)
    }
    expect(furnitureOverrideAllowed('wood', [])).toBe(true)
    expect(furnitureOverrideAllowed('metal', ['wood'])).toBe(false)
    expect(furnitureOverrideAllowed('glass', ['glass'])).toBe(true)
})

test('grey leather replaces brown albedo while retaining grain and roughness, with metal and wood preserved', () => {
    const leather = { textureUrl: 'brown.jpg', normalMapUrl: 'grain.jpg', roughnessMapUrl: 'roughness.jpg', swatch: '#8A6248' }
    expect(furnitureMaterialUrls(leather)).toEqual({ map: 'brown.jpg', normalMap: 'grain.jpg', roughnessMap: 'roughness.jpg' })
    expect(furnitureMaterialUrls(leather, '#8C8F93')).toEqual({ normalMap: 'grain.jpg', roughnessMap: 'roughness.jpg' })
    expect(furnitureMaterialColor(leather, false, '#8C8F93')).toBe('#8C8F93')
    expect(furnitureOverrideAllowed('carpetBlue', ['carpetBlue'], 'leather')).toBe(true)
    expect(furnitureOverrideAllowed('metalLegs', [], 'leather')).toBe(false)
    expect(furnitureOverrideAllowed('woodFrame', [], 'leather')).toBe(false)
    expect(furnitureOverrideAllowed('glass', [], 'leather')).toBe(false)
})

test('selected palettes work without introducing texture detail when textures are disabled', () => {
    const material = new MeshStandardMaterial()
    applyFurnitureSurface(material, 'wood', { wood: '#112233', upholstery: '#445566', metal: '#778899' }, false)
    expect(material.color.getHexString()).toBe('112233')
    expect(material.normalMap).toBeNull()
    applyFurnitureSurface(material, 'wood', undefined, true)
    expect(material.normalMap).not.toBeNull()
    applyFurnitureSurface(material, 'wood', undefined, false)
    expect(material.normalMap).toBeNull()
})

test('glazing keeps its authored transparency and mirrors get an opaque reflective coating', () => {
    const glass = new MeshStandardMaterial({ opacity: .5, transparent: true })
    applyFurnitureGlazing(glass)
    expect(glass.opacity).toBe(.5)
    expect(glass.transparent).toBe(true)
    const mirror = glass.clone()
    applyFurnitureGlazing(mirror, true)
    expect(mirror.opacity).toBe(1)
    expect(mirror.transparent).toBe(false)
    expect(mirror.metalness).toBe(1)
    expect(mirror.roughness).toBeLessThan(glass.roughness)
})

test('two objects and two map roles can share an image without changing each other', () => {
    const source = new Texture()
    const color = furnitureTextureView(source, 'map', 2, 3, true)
    const normal = furnitureTextureView(source, 'normalMap', .35, .35, false)
    expect(color.colorSpace).toBe(SRGBColorSpace)
    expect(normal.colorSpace).toBe(NoColorSpace)
    expect(source.colorSpace).toBe(NoColorSpace)
    expect(source.repeat.toArray()).toEqual([1, 1])
    expect(color.repeat.toArray()).toEqual([2, 3])
    expect(normal.repeat.toArray()).toEqual([.35, .35])
    expect(color.flipY).toBe(true)
    expect(normal.flipY).toBe(false)
    color.dispose()
    expect(normal.repeat.toArray()).toEqual([.35, .35])
})
