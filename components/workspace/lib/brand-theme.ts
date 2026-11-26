import type { EditorRoom, FloorPlanState } from './constants'
import type { RoomSceneConfig, SceneConfig } from './scene-config'
import { DEFAULT_FURNITURE_PALETTE, isCustomAsset } from './custom-furniture'

export type BrandTheme = { primary: string; secondary: string; accent: string }
export const DEFAULT_BRAND_THEME: BrandTheme = { primary: '#414A39', secondary: '#F8EFDF', accent: '#8E774F' }

export function brandSignColors(theme: BrandTheme) {
    return { backgroundColor: theme.primary, textColor: theme.secondary }
}

export function brandFurniturePalette(theme: BrandTheme, base = DEFAULT_FURNITURE_PALETTE) {
    return { ...base, upholstery: theme.primary, metal: theme.accent }
}

export function applyBrandTheme(fp: FloorPlanState, config: SceneConfig, room: EditorRoom, theme: BrandTheme) {
    const existing = config.rooms.find(entry => entry.roomId === room.id)
    const roomConfig: RoomSceneConfig = { ...existing, roomId: room.id, brandTheme: theme, wallColor: theme.secondary }
    return {
        sceneConfig: { ...config, rooms: [...config.rooms.filter(entry => entry.roomId !== room.id), roomConfig] },
        floor: {
            ...fp,
            wallDecor: fp.wallDecor.map(item => item.roomId === room.id && (item.type === 'brand_sign' || item.text)
                ? { ...item, ...brandSignColors(theme) } : item),
            furniture: fp.furniture.map(item => {
                const inside = item.x >= room.x && item.x <= room.x + room.width && item.z >= room.z && item.z <= room.z + room.depth
                return inside && isCustomAsset(item.type) ? {
                    ...item, finishPalette: brandFurniturePalette(theme, item.finishPalette),
                } : item
            }),
        },
    }
}
