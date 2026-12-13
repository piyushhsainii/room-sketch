import { createContext } from 'react'
import type { SceneQuality } from '../hooks/useSceneQuality'

export const FurnitureSuspended = createContext(false)
export const FurnitureQuality = createContext<SceneQuality>('high')

export function furnitureModelUrl(url: string, quality: SceneQuality, hasLevels = false) {
    return hasLevels && quality !== 'high' ? url.replace(/\.glb$/, '.' + quality + '.glb') : url
}
