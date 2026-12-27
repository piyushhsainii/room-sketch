import { LinearFilter, LinearMipmapLinearFilter, DataTexture, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, Vector2 } from 'three'
import type { MeshStandardMaterial, Texture } from 'three'
import type { PlacedFurniture } from './furniture-constants'
import { finishNoise } from '../texture/finish-noise'

export type FurnitureSurface = 'wood' | 'upholstery' | 'metal'

export const FURNITURE_SURFACES = {
    wood: { color: '#9B7C5A', roughness: .48, metalness: 0 },
    upholstery: { color: '#B5ADA2', roughness: .86, metalness: 0 },
    metal: { color: '#505453', roughness: .3, metalness: .82 },
} as const

/** Only semantic slots are restyled. Glass, leaves, bulbs and unnamed parts retain their authored finish. */
export function furnitureSurface(name: string): FurnitureSurface | undefined {
    if (/glass|mirror|plant|leaf|lamp|bulb|emissi/i.test(name)) return undefined
    if (/metal|steel|chrome|brass|alumin/i.test(name)) return 'metal'
    if (/carpet|fabric|cushion|leather|upholster|sofa|fur\b/i.test(name)) return 'upholstery'
    if (/wood|timber|oak|walnut/i.test(name)) return 'wood'
}

export function furnitureBodySurface(type: string): FurnitureSurface {
    return /sofa|chair|recliner|bench|^timberline_booth$|^bed(?:_|$)|stool/.test(type) ? 'upholstery' : 'wood'
}

export function furnitureOverrideAllowed(name: string, slots?: readonly string[], category?: string) {
    const surface = furnitureSurface(name)
    if ((category === 'leather' || category === 'fabric') && surface && surface !== 'upholstery') return false
    if (slots?.length) return slots.includes(name) || slots.includes(name.replace(/\.\d{3}$/, ''))
    return !/glass|mirror|plant|leaf|lamp|bulb|emissi/i.test(name)
}

/** A wood-only table or metal-only chair still needs a target for a fabric finish.
 * Prefer the body over hardware and never expand an explicit slot list. */
export function furnitureFinishSlots(names: string[], slots?: readonly string[], category?: string) {
    const targets = names.filter(name => furnitureOverrideAllowed(name, slots, category))
    if (targets.length || slots?.length) return new Set(targets)
    const allowed = names.filter(name => furnitureOverrideAllowed(name))
    const wood = allowed.filter(name => furnitureSurface(name) === 'wood')
    return new Set(wood.length ? wood : allowed)
}

/** A color replacement keeps physical grain without multiplying by a brown albedo. */
export function furnitureMaterialUrls(material: { textureUrl?: string; normalMapUrl?: string; roughnessMapUrl?: string } | undefined, tint?: string) {
    if (!material) return null
    const urls: Record<string, string> = {}
    if (material.textureUrl && !tint) urls.map = material.textureUrl
    if (material.normalMapUrl) urls.normalMap = material.normalMapUrl
    if (material.roughnessMapUrl) urls.roughnessMap = material.roughnessMapUrl
    return Object.keys(urls).length ? urls : null
}

export function furnitureMaterialColor(material: { swatch: string }, hasColorMap: boolean, tint?: string) {
    return tint ?? (hasColorMap ? '#FFFFFF' : material.swatch)
}

/** Environment reflections on glass stay distinct from an opaque mirror coating. */
export function applyFurnitureGlazing(material: MeshStandardMaterial, mirror = false) {
    material.roughness = mirror ? .035 : .09
    material.metalness = mirror ? 1 : .05
    if (mirror) {
        material.color.set('#D7DFDE')
        material.opacity = 1
        material.transparent = false
    }
}

// Small, shared normal maps add a material response without downloading assets.
// Neutral normal vectors and restrained amplitudes keep detail below furniture scale.
const detailMaps = new Map<FurnitureSurface, DataTexture>()
let oakVariation: DataTexture | undefined

/** A small linear roughness texture sharing the oak albedo's UVs and grain phase. */
export function oakRoughness() {
    if (!oakVariation) {
        const grain = furnitureGrain('wood')
        const pixels = new Uint8Array(grain.image.data!.length)
        for (let i = 0; i < pixels.length; i += 4) {
            pixels[i + 1] = 122 + (238 - grain.image.data![i])
            pixels[i + 3] = 255
        }
        oakVariation = new DataTexture(pixels, grain.image.width, grain.image.height)
        oakVariation.wrapS = oakVariation.wrapT = RepeatWrapping
        oakVariation.generateMipmaps = true
        oakVariation.minFilter = LinearMipmapLinearFilter
        oakVariation.magFilter = LinearFilter
        oakVariation.needsUpdate = true
    }
    return oakVariation
}

const grains = new Map<FurnitureSurface, DataTexture>()
export function furnitureGrain(surface: FurnitureSurface) {
    surfaceDetail(surface)
    return grains.get(surface)!
}

function surfaceDetail(surface: FurnitureSurface) {
    let map = detailMaps.get(surface)
    if (map) return map
    const size = 128, data = new Uint8Array(size * size * 4)
    const tones = new Uint8Array(data.length)
    const grainRow = finishNoise(size, surface === 'wood' ? 9 : 48, 64, 0x5fa834)
    for (let y = 0; y < size; y++) {
        const fibers = grainRow(y)
        for (let x = 0; x < size; x++) {
            const offset = (y * size + x) * 4
            const u = x * Math.PI * 2 / size, v = y * Math.PI * 2 / size
            const grain = Math.sin(v*19 + 2*Math.sin(u) + .75*Math.sin(3*u + 5*v))
            const pores = .55 * Math.sin(v*46 + Math.cos(u*4)) * Math.cos(u*5 + v) + .8 * fibers[x]
            const weave = ((x % 4 < 2) === (y % 4 < 2) ? 1 : -1) * (1 + fibers[x] * .24)
            data[offset] = 128 + Math.round(surface === 'wood' ? 5*pores : 19*weave*Math.sin(32*u))
            data[offset + 1] = 128 + Math.round(surface === 'wood' ? 17*grain+8*pores : -19*weave*Math.sin(32*v))
            const value = surface === 'wood' ? 238 + grain*10 + pores*5 : 244 + weave*6 + fibers[x]*3
            tones.fill(Math.round(value), offset, offset + 3)
            tones[offset + 3] = 255
            data[offset + 2] = 255
            data[offset + 3] = 255
        }
    }
    const albedo = new DataTexture(tones, size, size, RGBAFormat)
    albedo.wrapS = albedo.wrapT = RepeatWrapping
    albedo.colorSpace = SRGBColorSpace
    albedo.generateMipmaps = true
    albedo.minFilter = LinearMipmapLinearFilter
    albedo.magFilter = LinearFilter
    albedo.needsUpdate = true
    grains.set(surface, albedo)
    map = new DataTexture(data, size, size, RGBAFormat)
    map.wrapS = map.wrapT = RepeatWrapping
    map.generateMipmaps = true
    map.minFilter = LinearMipmapLinearFilter
    map.magFilter = LinearFilter
    map.colorSpace = NoColorSpace
    map.needsUpdate = true
    detailMaps.set(surface, map)
    return map
}

export function applyFurnitureSurface(material: MeshStandardMaterial, surface: FurnitureSurface,
    palette: PlacedFurniture['finishPalette'], textured: boolean) {
    const finish = FURNITURE_SURFACES[surface]
    if (palette) material.color.set(palette[surface])
    material.roughness = finish.roughness
    material.metalness = finish.metalness
    if (!textured && material.normalMap === detailMaps.get(surface)) material.normalMap = null
    if (textured && surface !== 'metal' && !material.normalMap) {
        material.normalMap = surfaceDetail(surface)
        material.normalScale = new Vector2(.24, .24)
    }
}

/** Each consumer owns its sampling transform; color and data maps never share color-space state. */
export function furnitureTextureView(source: Texture, role: string, repeatX: number, repeatY: number, flipY: boolean) {
    const texture = source.clone()
    texture.colorSpace = role === 'map' ? SRGBColorSpace : NoColorSpace
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.repeat.set(repeatX, repeatY)
    texture.flipY = flipY
    texture.needsUpdate = true
    return texture
}
