import type { Floor } from './floor-data'
import type { SceneQuality } from '../hooks/useSceneQuality'
import { resolveLightTransform } from './lights/resolveLightPosition'
import { workspaceLights } from './light-controls'

export const REAL_LIGHT_LIMITS = { performance: 8, balanced: 16, high: 32 } as const

type Layer = 'general' | 'outdoor' | 'cove'
const GENERAL = new Set(['ceiling_recessed', 'ceiling_pendant', 'track_lighting', 'chandelier'])

/** One fixture per zone before additional fixtures in that same zone. */
function spreadZones(zones: Map<string, { id: string; priority: number }[]>) {
    const groups = [...zones.values()].map(lights => lights.sort((a, b) => a.priority - b.priority))
    const result: string[] = []
    for (let i = 0; groups.some(group => i < group.length); i++)
        for (const group of groups) if (group[i]) result.push(group[i].id)
    return result
}

/** Bound shader light counts while reserving illumination for rooms, outdoor
 * zones and coves. Fixture-array order must not leave the rest of a mansion
 * dark just because its garage has many ceiling lights. */
export function resolveRealLightIds(floors: readonly Floor[], activeFloorId: string, quality: SceneQuality) {
    const queues = [...floors]
        .sort((a, b) => Number(b.id === activeFloorId) - Number(a.id === activeFloorId) || a.order - b.order)
        .map(floor => {
            const zones: Record<Layer, Map<string, { id: string; priority: number }[]>> = {
                general: new Map(), outdoor: new Map(), cove: new Map(),
            }
            for (const light of workspaceLights(floor.state)) {
                // Reserve slots even while off: power changes must only update
                // uniforms, never change scene topology and recompile shaders.
                if (light.type === 'string_lights' && (light.pathNodeIds?.length ?? 0) < 2) continue
                const transform = resolveLightTransform(light, floor.state)
                if (!transform) continue
                const [x, , z] = transform.pos
                const room = floor.state.rooms.find(room =>
                    x >= room.x && x <= room.x + room.width && z >= room.z && z <= room.z + room.depth)
                const layer: Layer = light.type === 'shelf_strip' ? 'cove'
                    : light.type === 'outdoor_bollard' || light.type === 'string_lights' || !room && !GENERAL.has(light.type)
                        ? 'outdoor' : 'general'
                const zone = room?.id ?? `${Math.floor(x / 8)}:${Math.floor(z / 8)}`
                const group = zones[layer].get(zone) ?? []
                group.push({ id: light.id, priority: GENERAL.has(light.type) ? 0 : 1 })
                zones[layer].set(zone, group)
            }
            const ordered = { general: spreadZones(zones.general), outdoor: spreadZones(zones.outdoor), cove: spreadZones(zones.cove) }
            return {
                coverage: { general: ordered.general.slice(0, zones.general.size), outdoor: ordered.outdoor.slice(0, zones.outdoor.size), cove: ordered.cove.slice(0, zones.cove.size) },
                extra: { general: ordered.general.slice(zones.general.size), outdoor: ordered.outdoor.slice(zones.outdoor.size), cove: ordered.cove.slice(zones.cove.size) },
            }
        })
    const result = new Set<string>(), limit = REAL_LIGHT_LIMITS[quality]
    for (const phase of ['coverage', 'extra'] as const) {
        const indices: Record<Layer, number[]> = { general: queues.map(() => 0), outdoor: queues.map(() => 0), cove: queues.map(() => 0) }
        const nextFloor: Record<Layer, number> = { general: 0, outdoor: 0, cove: 0 }
        function take(layer: Layer) {
            for (let offset = 0; offset < queues.length; offset++) {
                const index = (nextFloor[layer] + offset) % queues.length
                const id = queues[index][phase][layer][indices[layer][index]]
                if (!id) continue
                indices[layer][index]++
                nextFloor[layer] = (index + 1) % queues.length
                result.add(id)
                return true
            }
            return false
        }
        while (result.size < limit) {
            let added = false
            for (const layer of ['general', 'general', 'general', 'outdoor', 'cove'] as const) {
                if (result.size >= limit) break
                added = take(layer) || added
            }
            if (!added) break
        }
    }
    return result
}
