import type { DoorStyle, FloorMaterial, WallMaterial } from './constants'
import type { PlacedLight } from '../lights-constant'
import type { BrandTheme } from './brand-theme'

/** Canonical editor configuration. WorkspaceConfig is a derived legacy view. */
export type RoomSceneConfig = {
    roomId: string
    brandTheme?: BrandTheme
    wallColor?: string
    wallMaterial?: WallMaterial
    floorMaterial?: FloorMaterial
    wallOverrides?: Partial<Record<'north' | 'south' | 'east' | 'west', { color?: string; material?: WallMaterial }>>
    exteriorWallColor?: string
    exteriorWallMaterial?: WallMaterial
    baseboardColor?: string
    ceilingColor?: string
    wallMaterialSide?: 'interior' | 'exterior' | 'both'
}

export type SceneWeather = 'fair' | 'cloudy' | 'rain' | 'snow'

export type SceneConfig = {
    ambientIntensity: number
    wallRoughness: number
    wallTextured: boolean
    showFurniture: boolean
    showLabels: boolean
    fogEnabled: boolean
    doorStyle: DoorStyle
    globalFloorMaterial: FloorMaterial
    globalWallMaterial?: WallMaterial
    groundMaterial?: string
    rooms: RoomSceneConfig[]
    lights: PlacedLight[]
    lightsEnabled?: boolean // fixture illumination; sunlight remains independent
    weather?: SceneWeather
    sunTemperatureK?: number // omitted = automatic colour from scene time
    sunToolEnabled?: boolean
    sunTimeOfDay?: number      // 0–24, default 12
    sunCompassHeading?: number // 0–360°, default 180
}
