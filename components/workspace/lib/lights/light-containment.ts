import type { FloorPlanState } from '../constants'
import type { PlacedLight } from '../../lights-constant'
import { resolveLightTransform } from './resolveLightPosition'

export type LightContainment = {
    bounds: [number, number, number, number] // minX, maxX, minZ, maxZ
    heights: [number, number]
    plane: [number, number, number] // nx*x + nz*z + c >= 0
}
const FAR = 1e8
export const UNCONTAINED: LightContainment = { bounds: [-FAR, FAR, -FAR, FAR], heights: [-FAR, FAR], plane: [0, 0, 1] }
const EPS = .004

/** Conservative architectural zones, independent of inspection/camera visibility.
 * Openings do not transport fixture light between zones. This is not GI. */
export function resolveLightContainment(light: PlacedLight, fp: FloorPlanState): LightContainment {
    const transform = resolveLightTransform(light, fp)
    const anchor = light.indoorAnchor
    const hostId = anchor?.kind === 'room_edge' ? anchor.targetId : light.roomId
    const host = fp.rooms.find(room => room.id === hostId)
    let [x, , z] = transform?.pos ?? [light.x ?? 0, light.heightOffset, light.z ?? 0]
    if (light.type === 'string_lights') {
        const nodes = (light.pathNodeIds ?? []).map(id => fp.lineNodes.find(node => node.id === id)).filter(node => !!node)
        const lengths = nodes.slice(1).map((node, i) => Math.hypot(node.x - nodes[i].x, node.z - nodes[i].z))
        const count = light.bulbCount ?? 12
        let distance = lengths.reduce((a, b) => a + b, 0) * Math.floor(count / 2) / Math.max(1, count - 1)
        for (let i = 0; i < lengths.length; i++) {
            if (distance <= lengths[i] || i === lengths.length - 1) {
                const t = lengths[i] ? distance / lengths[i] : 0
                x = nodes[i].x + (nodes[i + 1].x - nodes[i].x) * t
                z = nodes[i].z + (nodes[i + 1].z - nodes[i].z) * t
                break
            }
            distance -= lengths[i]
        }
    }
    const room = host ?? fp.rooms.filter(room => x >= room.x && x <= room.x + room.width && z >= room.z && z <= room.z + room.depth)
        .sort((a, b) => a.width * a.depth - b.width * b.depth)[0]
    const solid = room && (room.wallType ?? 'solid') === 'solid'
    const inward = light.facingInward !== false || !!anchor
    const domain: LightContainment = {
        bounds: [...UNCONTAINED.bounds], heights: [...UNCONTAINED.heights], plane: [...UNCONTAINED.plane],
    }
    if (solid && inward) {
        const t = room.wallThickness ?? .15
        // Room3D authors walls inside the room rectangle, not about its centreline.
        domain.bounds = [room.x + t - EPS, room.x + room.width - t + EPS,
            room.z + t - EPS, room.z + room.depth - t + EPS]
        domain.heights = [-.03, fp.roomHeight - EPS]
    }
    const side = anchor?.kind === 'room_edge' ? anchor.side : light.wall
    if (host && side && (host.wallType ?? 'solid') === 'solid') {
        const t = (host.wallThickness ?? .15) / 2
        const [nx, nz, c] = side === 'north' ? [0, 1, -host.z - t] : side === 'south' ? [0, -1, host.z + host.depth - t]
            : side === 'west' ? [1, 0, -host.x - t] : [-1, 0, host.x + host.width - t]
        const sign = inward ? 1 : -1
        domain.plane = [nx * sign, nz * sign, c * sign + EPS]
    } else if (light.segmentNodeIds && transform) {
        const [aId, bId] = light.segmentNodeIds
        const a = fp.lineNodes.find(node => node.id === aId), b = fp.lineNodes.find(node => node.id === bId)
        const segment = fp.lineSegments.find(segment => segment.nodeIds.includes(aId) && segment.nodeIds.includes(bId))
        if (a && b && (segment?.wallType ?? 'solid') === 'solid') {
            const nx = Math.sin(transform.rot), nz = Math.cos(transform.rot)
            domain.plane = [nx, nz, -nx * a.x - nz * a.z + EPS]
        }
    }
    return domain
}

/** CPU oracle for the shader predicate, useful for architectural regression tests. */
export function lightContains(domain: LightContainment, x: number, y: number, z: number) {
    const [minX, maxX, minZ, maxZ] = domain.bounds
    return x >= minX && x <= maxX && z >= minZ && z <= maxZ && y >= domain.heights[0] && y <= domain.heights[1]
        && domain.plane[0] * x + domain.plane[1] * z + domain.plane[2] >= 0
}
