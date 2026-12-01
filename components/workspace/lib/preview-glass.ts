/** Retain tint/roughness/environment reflections, without a whole-scene
 * refraction render target in navigation previews. Never mutate source assets. */
export function previewGlassParameters(transmission: number, opacity: number, approximate: boolean) {
    return approximate && transmission > 0
        ? { transmission: 0, transparent: true, depthWrite: false, opacity: Math.min(opacity, 1 - transmission * .78) }
        : { transmission, opacity }
}
