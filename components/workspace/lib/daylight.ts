import { Box3, Vector3 } from 'three'
import type { FloorPlanState } from './constants'
import type { SceneQuality } from '../hooks/useSceneQuality'
import type { LightContainment } from './lights/light-containment'
import { physicalOpenings } from './physical-walls'
import type { SunVector } from './sunPosition'

/** Fit the sun to the visible building, including displaced plans and upper floors.
 * A sphere keeps coverage independent of compass heading. Bias scales with texel size. */
export function fitSunShadow(bounds: Box3, vector: SunVector, resolution: number) {
    const center = bounds.getCenter(new Vector3())
    const extent = Math.max(3, bounds.getSize(new Vector3()).length() * .54)
    const direction = new Vector3(vector.x, Math.max(.05, vector.y), vector.z).normalize()
    const position = center.clone().addScaledVector(direction, extent * 2)
    return {
        center, direction, position, extent, far: extent * 4,
        normalBias: Math.min(.025, Math.max(.002, extent * 1.4 / resolution)),
    }
}

type AperturePlan = Pick<FloorPlanState, 'rooms' | 'openings' | 'roomHeight' | 'lineNodes' | 'closedShapes'>
type Zone = { id: string; bounds: LightContainment['bounds']; inset: number }

function daylightZones(fp: AperturePlan) {
    const zones: Zone[] = []
    for (const room of fp.rooms) {
        if (room.wallType === 'open' || room.wallType === 'railing') continue
        zones.push({ id: room.id, bounds: [room.x, room.x + room.width, room.z, room.z + room.depth], inset: room.wallThickness ?? .15 })
    }
    const nodes = new Map(fp.lineNodes.map(node => [node.id, node]))
    for (const shape of fp.closedShapes ?? []) {
        const points = shape.nodeIds.map(id => nodes.get(id)).filter(node => !!node)
        if (points.length < 3 || shape.cutout?.enabled) continue
        const xs = points.map(p => p.x), zs = points.map(p => p.z)
        const bounds: Zone['bounds'] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
        const area = Math.abs(points.reduce((sum, a, i) => {
            const b = points[(i + 1) % points.length]
            return sum + a.x * b.z - b.x * a.z
        }, 0)) / 2
        // The containment shader supports a box and one plane. Don't leak light
        // across a neighbouring room by approximating a concave footprint.
        if (Math.abs(area - (bounds[1] - bounds[0]) * (bounds[3] - bounds[2])) < .001)
            zones.push({ id: shape.id, bounds, inset: .075 })
    }
    return zones
}

export function daylightWindows(fp: AperturePlan, quality: SceneQuality) {
    const zones = daylightZones(fp)
    const windows = physicalOpenings(fp).flatMap(({ opening, a, b }) => {
        const { width, height, sillHeight } = opening
        if (opening.type !== 'window' || !(width > 0 && height > 0 && Number.isFinite(sillHeight))) return []
        const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2
        const nx = (a.z - b.z) / width, nz = (b.x - a.x) / width
        const zoneAt = (offset: number) => zones.find(({ bounds: [l, r, t, d] }) =>
            x + nx * offset > l && x + nx * offset < r && z + nz * offset > t && z + nz * offset < d)
        const front = zoneAt(.04), back = zoneAt(-.04)
        const zone = front ?? back
        if (!zone || (front && back)) return [] // interior partitions have no exterior sky
        const dx = front ? nx : -nx, dz = front ? nz : -nz
        const t = zone.inset - .005
        const [l, r, top, bottom] = zone.bounds
        const containment: LightContainment = {
            bounds: [l + t, r - t, top + t, bottom - t],
            heights: [-.02, fp.roomHeight + .005],
            plane: [dx, dz, -dx * x - dz * z],
        }
        const transmission = opening.glazing === 'smoked' ? .4 : opening.glazing === 'frosted' ? .75 : 1
        return [{
            id: opening.id, room: zone.id, width, height, dx, dz, containment, transmission,
            position: new Vector3(x + dx * zone.inset, sillHeight + height / 2, z + dz * zone.inset),
            rotation: Math.atan2(-dx, -dz), area: width * height * transmission,
        }]
    }).sort((a, b) => b.area - a.area || a.id.localeCompare(b.id))
    // Cover distinct rooms before giving a second window to the same room.
    const seen = new Set<string>()
    const first: typeof windows = [], rest: typeof windows = []
    for (const window of windows) {
        const bucket = seen.has(window.room) ? rest : first
        bucket.push(window)
        seen.add(window.room)
    }
    return [...first, ...rest].slice(0, quality === 'high' ? 4 : quality === 'balanced' ? 2 : 0)
}
