import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three'
import { subwayId, subwayMaterials, type SubwayTile } from './subway-catalog'
import { finishNoise } from './finish-noise'

const size = 512
const sources = new Map<string, ReturnType<typeof bakeTile>>()

function makeTexture(bytes: Uint8Array, color = false) {
    const texture = new DataTexture(bytes, size, size)
    if (color) texture.colorSpace = SRGBColorSpace
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.generateMipmaps = true
    texture.minFilter = LinearMipmapLinearFilter
    texture.magFilter = LinearFilter
    texture.anisotropy = 4
    return texture
}

// Bake ordinary standard-material maps, including tangent-space bevels.
// The interactive renderer and path tracer can both sample the same textures.
function bakeTile(tile: SubwayTile) {
    const def = subwayMaterials[subwayId(tile)]
    const rgb = Number.parseInt(def.color.slice(1), 16)
    const red = rgb >> 16, green = (rgb >> 8) & 255, blue = rgb & 255
    const color = new Uint8Array(size * size * 4)
    const normal = new Uint8Array(color.length)
    const roughness = new Uint8Array(color.length)
    const mm = 2 * tile.width / size
    const variation = [-0.04, 0.06, 0.02, -0.07, 0.04, -0.01, -0.02, 0.05]
    const wave = Array.from({ length: size }, (_, i) => Math.sin(i * 2 * Math.PI / size))
    // Broad firing variation and finer orange peel share the existing maps.
    const firingRow = finishNoise(size, 12, 12, 0x82fa4)
    const grainRow = finishNoise(size, 128, 128, 0xff25a)
    for (let y = 0; y < size; y++) {
        const firing = firingRow(y), grain = grainRow(y)
        const row = Math.floor(y / (size / 4))
        const shift = tile.bond === 'staggered' && row % 2 ? size / 4 : 0
        const v = (y + 0.5) % (size / 4) - size / 8
        const dy = (size / 8 - Math.abs(v)) * mm
        for (let x = 0; x < size; x++) {
            const column = Math.floor((x + shift) / (size / 2)) % 2
            const u = (x + shift + 0.5) % (size / 2) - size / 4
            const dx = (size / 4 - Math.abs(u)) * mm
            const i = 4 * (x + y * size)
            const edge = Math.min(dx, dy) - 1.5 // 3 mm grout
            const coverage = Math.max(0, Math.min(1, edge / mm + 0.5))
            const grout = 1 - coverage
            const tone = variation[2 * row + column]
            const ripple = wave[(x * 7 + y * 3) % size] * wave[(y * 5 + x) % size]
            const shade = coverage * (1 + tone + 0.008 * ripple + 0.016 * firing[x])
            const mortar = grout * (1 + grain[x] * 0.055)
            color[i] = Math.min(255, red * shade + mortar * 178)
            color[i + 1] = Math.min(255, green * shade + mortar * 174)
            color[i + 2] = Math.min(255, blue * shade + mortar * 161)
            color[i + 3] = 255

            const bevel = coverage * Math.max(0, 1 - edge / 2.4) * 0.68
            const nx = (dx <= dy ? Math.sign(u) * bevel : 0) + coverage * (ripple * 0.009 + tone * 0.25 + grain[x] * .012)
            const ny = (dy <= dx ? Math.sign(v) * bevel : 0) + coverage * (wave[(y * 9 + x) % size] * 0.006 - tone * 0.15 + grain[(x + 37) % size] * .012)
            const length = 127.5 / Math.sqrt(nx * nx + ny * ny + 1)
            normal[i] = Math.round(127.5 + nx * length)
            normal[i + 1] = Math.round(127.5 + ny * length)
            normal[i + 2] = Math.round(127.5 + length)
            normal[i + 3] = 255
            // Three samples roughness from the green channel.
            // Clearcoat uses red, roughness uses green. Grout never receives glaze.
            roughness[i] = Math.round(255 * coverage)
            const glaze = def.roughness + tone * .35 + firing[x] * .031 + grain[x] * .018
            roughness[i + 1] = (coverage * glaze + grout * (.88 + grain[x] * .06)) * 255
            roughness[i + 3] = 255
        }
    }
    return { map: makeTexture(color, true), normalMap: makeTexture(normal), roughnessMap: makeTexture(roughness) }
}

export function subwayMaps(tile: SubwayTile, repeatX: number, repeatY: number, offsetX: number, offsetY: number) {
    const key = subwayId(tile)
    let source = sources.get(key)
    if (!source) {
        source = bakeTile(tile)
        // Limit retained CPU pixel data to four recent finishes (12 MiB).
        // Active surfaces keep their own references to the shared sources.
        if (sources.size >= 4) sources.delete(sources.keys().next().value!)
        sources.set(key, source)
    }
    const maps = { map: source.map.clone(), normalMap: source.normalMap.clone(), roughnessMap: source.roughnessMap.clone() }
    for (const map of Object.values(maps)) {
        map.repeat.set(repeatX, repeatY)
        map.offset.set(offsetX, offsetY)
        map.updateMatrix()
        map.needsUpdate = true
    }
    return maps
}
