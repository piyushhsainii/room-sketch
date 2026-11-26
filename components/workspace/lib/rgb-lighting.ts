import type { EditorRoom, FloorPlanState } from './constants'
import { resolveLightTransform } from './lights/resolveLightPosition'
import type { SceneQuality } from '../hooks/useSceneQuality'

export const LIGHT_MODES = ['static', 'breathing', 'rainbow', 'music_reactive'] as const
export type LightMode = typeof LIGHT_MODES[number]
export const ROOM_MOODS = ['cyberpunk', 'warm', 'cool', 'off'] as const
export type RoomMood = typeof ROOM_MOODS[number]

export const MOOD_LIGHTS = {
    cyberpunk: { colors: ['#A855F7', '#22D3EE', '#F4479B'], intensity: 1.45 },
    warm: { colors: ['#FF9F5C', '#FFD19B'], intensity: 1 },
    cool: { colors: ['#7F9DFF', '#63DCF4'], intensity: 1.15 },
    off: { colors: ['#FFFFFF'], intensity: 0 },
} as const

export function roomRgbEnabled() {
    return process.env.NEXT_PUBLIC_ROOM_RGB === undefined ? process.env.NODE_ENV !== 'production' : process.env.NEXT_PUBLIC_ROOM_RGB === 'true'
}

export function isStripHost(type: string) {
    return /desk|surface|table|shelv|ledge|bookcase|counter/.test(type)
}

export function roomMoodLights(fp: FloorPlanState, room: EditorRoom) {
    return fp.lights.filter(light => {
        if (light.type !== 'shelf_strip') return false
        if (light.indoorAnchor?.kind === 'room_edge') return light.indoorAnchor.targetId === room.id
        if (!light.indoorAnchor && light.roomId) return light.roomId === room.id
        const transform = resolveLightTransform(light, fp)
        if (!transform) return false
        const [x, , z] = transform.pos
        return x >= room.x && x <= room.x + room.width && z >= room.z && z <= room.z + room.depth
    })
}

export function setRoomMood(fp: FloorPlanState, room: EditorRoom, mood: RoomMood) {
    const affected = new Map(roomMoodLights(fp, room).map((light, index) => [light.id, index]))
    const { colors, intensity } = MOOD_LIGHTS[mood]
    return fp.lights.map(light => {
        const index = affected.get(light.id)
        if (index === undefined) return light
        if (mood === 'off') return { ...light, intensity: 0 }
        return { ...light, color: colors[index % colors.length], intensity, mode: 'static' as const }
    })
}

export function stripLightingBudget(floors: readonly FloorPlanState[], quality: SceneQuality) {
    const limit = { performance: 0, balanced: 4, high: 8 }[quality]
    const strips = floors.flatMap(floor => floor.lights.filter(light => light.type === 'shelf_strip' &&
        light.intensity > 0 && light.mode !== 'music_reactive' && resolveLightTransform(light, floor)))
    return new Set(strips.slice(0, limit).map(light => light.id))
}

export function lightFrame(mode: LightMode | undefined, seconds: number) {
    return {
        gain: mode === 'music_reactive' ? 0 : mode === 'breathing' ? .35 + .65 * (.5 - .5 * Math.cos(seconds * Math.PI / 2)) : 1,
        hue: mode === 'rainbow' ? (seconds / 12 % 1 + 1) % 1 : undefined,
    }
}
