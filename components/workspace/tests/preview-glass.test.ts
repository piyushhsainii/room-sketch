import { MeshPhysicalMaterial } from 'three'
import { previewGlassParameters } from '../lib/preview-glass'

test('navigation glass leaves the transmissive render queue while retaining see-through opacity', () => {
    const material = new MeshPhysicalMaterial({ transmission: .95, opacity: 1, roughness: .02, color: '#dfe9e8' })
    const color = material.color.getHexString()
    Object.assign(material, previewGlassParameters(material.transmission, material.opacity, true))
    expect(material.transmission).toBe(0)
    expect(material.transparent).toBe(true)
    expect(material.depthWrite).toBe(false)
    expect(material.opacity).toBeGreaterThan(.2)
    expect(material.opacity).toBeLessThan(.3)
    expect(material.roughness).toBe(.02)
    expect(material.color.getHexString()).toBe(color)
})

test('existing fade opacity is preserved and detailed views retain physical transmission', () => {
    expect(previewGlassParameters(.85, .1, true).opacity).toBe(.1)
    expect(previewGlassParameters(.85, .35, false)).toEqual({ transmission: .85, opacity: .35 })
    expect(previewGlassParameters(0, 1, true)).toEqual({ transmission: 0, opacity: 1 })
})
