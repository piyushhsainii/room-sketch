import { DataTexture, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, Vector2 } from 'three'
import type { MeshStandardMaterial, Texture } from 'three'
import type { PlacedFurniture } from './furniture-constants'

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
    return /sofa|chair|recliner|bench|bed(?:_|$)|stool/.test(type) ? 'upholstery' : 'wood'
}

export function furnitureOverrideAllowed(name: string, slots?: readonly string[], category?: string) {
    const surface = furnitureSurface(name)
    if ((category === 'leather' || category === 'fabric') && surface && surface !== 'upholstery') return false
    if (slots?.length) return slots.includes(name)
    return !/glass|mirror|plant|leaf|lamp|bulb|emissi/i.test(name)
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
function surfaceDetail(surface: FurnitureSurface) {
    let map = detailMaps.get(surface)
    if (map) return map
    const size = 64, data = new Uint8Array(size * size * 4)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const offset = (y * size + x) * 4
        const grain = Math.sin(y * Math.PI / 4 + .4 * Math.sin(x * Math.PI / 16))
        data[offset] = surface === 'wood' ? 128 + Math.round(grain * 9) : 128 + (x % 2 ? 9 : -9)
        data[offset + 1] = surface === 'wood' ? 128 + Math.round(grain * 3) : 128 + (y % 2 ? 9 : -9)
        data[offset + 2] = 255
        data[offset + 3] = 255
    }
    map = new DataTexture(data, size, size, RGBAFormat)
    map.wrapS = map.wrapT = RepeatWrapping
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
