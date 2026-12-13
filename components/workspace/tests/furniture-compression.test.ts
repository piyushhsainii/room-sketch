import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import manifest from '../lib/furniture-compression.json'

test('optimized furniture preserves source fallback and reduces total wire bytes', () => {
    let before = 0
    let after = 0
    let gpuTextures = 0
    for (const [source, variant] of Object.entries(manifest)) {
        const original = readFileSync('public' + source)
        const optimized = readFileSync('public' + variant.url)
        expect(optimized.length).toBeLessThan(original.length)
        expect(optimized.readUInt32LE(8)).toBe(optimized.length)
        const json = JSON.parse(optimized.toString('utf8', 20, 20 + optimized.readUInt32LE(12)))
        expect(variant.ktx2).toBe((json.extensionsRequired ?? []).includes('KHR_texture_basisu'))
        if (variant.ktx2) gpuTextures++
        before += gzipSync(original).byteLength
        after += gzipSync(optimized).byteLength
    }
    expect(gpuTextures).toBeGreaterThan(0)
    expect(after).toBeLessThan(before)
})
