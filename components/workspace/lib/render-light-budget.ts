import type { Floor } from './floor-data'
import type { SceneQuality } from '../hooks/useSceneQuality'
import { resolveLightTransform } from './lights/resolveLightPosition'

export const REAL_LIGHT_LIMITS = { performance: 4, balanced: 12, high: 24 } as const

/** Budget the entire scene, not each floor. Fixtures remain visible/emissive.
 * Round-robin floors prevents an upper storey losing all illumination. Stable
 * ordering avoids changing shader light counts while the camera moves. */
export function resolveRealLightIds(floors: readonly Floor[], activeFloorId: string, quality: SceneQuality) {
    const queues = [...floors].sort((a, b) => Number(b.id === activeFloorId) - Number(a.id === activeFloorId) || a.order - b.order)
        .map(floor => floor.state.lights.filter(light => light.intensity > 0 &&
            (light.type === 'string_lights' ? (light.pathNodeIds?.length ?? 0) > 1 : !!resolveLightTransform(light, floor.state)))
            .sort((a, b) => Number(!['ceiling_recessed', 'ceiling_pendant', 'track_lighting', 'chandelier'].includes(a.type)) -
                Number(!['ceiling_recessed', 'ceiling_pendant', 'track_lighting', 'chandelier'].includes(b.type))))
    const result = new Set<string>(), limit = REAL_LIGHT_LIMITS[quality]
    for (let index = 0; result.size < limit && queues.some(q => index < q.length); index++)
        for (const queue of queues) {
            if (result.size >= limit) break
            if (queue[index]) result.add(queue[index].id)
        }
    return result
}
