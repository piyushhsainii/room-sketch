import { createContext } from 'react'
import type { Material, Texture } from 'three'

export const SceneTextures = createContext(true)

// Strip surface maps from an owned material without touching cached GLTF
// materials, environment lighting, or the source textures.
export function removeSurfaceMaps(material: Material) {
    const maps = material as unknown as Record<string, Texture | null>
    for (const key of Object.keys(maps)) {
        if (key !== 'envMap' && /map$/i.test(key) && maps[key]?.isTexture) maps[key] = null
    }
}
