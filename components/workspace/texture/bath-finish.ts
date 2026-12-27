import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three'
import { finishNoise } from './finish-noise'

type Finish = 'stone' | 'ceramic' | 'brass' | 'metal' | 'steel'
const maps = new Map<Finish, DataTexture>()

// Shared, periodic maps. Only stone is albedo. Green stores linear
// roughness for the ceramic glaze and brushed hardware.
export function bathFinish(kind: Finish) {
    const cached = maps.get(kind)
    if (cached) return cached
    const size = kind === 'stone' ? 256 : 128
    const pixels = new Uint8Array(size * size * 4)
    const coarse = finishNoise(size, 4, 5, 71921)
    const fine = finishNoise(size, kind === 'ceramic' ? 48 : 9, 96, 38107)
    for (let y=0;y<size;y++) {
        const row = coarse(y), detail = fine(y)
        for (let x=0;x<size;x++) {
            const i = (y*size+x)*4
            if (kind === 'stone') {
                const phase = Math.PI*(x+2*y)/size + row[x]*1.6 + detail[x]*.12
                const vein = Math.exp(-Math.abs(Math.sin(phase))*17)
                const tone = Math.round(244 + 9*row[x] - 57*vein + 2*detail[x])
                pixels.fill(tone,i,i+3)
            } else {
                const glaze = kind === 'ceramic'
                const base = glaze ? 40 : kind === 'brass' ? 51 : 73
                pixels[i+1] = Math.round(base + (glaze ? 5 : 15)*detail[x] + 5*row[x])
            }
            pixels[i+3] = 255
        }
    }
    const map = new DataTexture(pixels,size,size)
    if (kind === 'stone') map.colorSpace = SRGBColorSpace
    map.wrapS = map.wrapT = RepeatWrapping
    map.generateMipmaps = true
    map.minFilter = LinearMipmapLinearFilter
    map.magFilter = LinearFilter
    map.needsUpdate = true
    maps.set(kind,map)
    return map
}
