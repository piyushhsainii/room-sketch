import type { FloorPlanState } from './constants'
import { physicalOpenings, type WallPoint } from './physical-walls'

export function containsPoint(p: WallPoint, polygon: WallPoint[]) {
    let inside = false
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[i], b = polygon[j]
        if ((a.z > p.z) !== (b.z > p.z) && p.x < (b.x - a.x) * (p.z - a.z) / (b.z - a.z) + a.x) inside = !inside
    }
    return inside
}

export function floorSpaces(fp: FloorPlanState) {
    const nodes = new Map(fp.lineNodes.map(n => [n.id, n]))
    return [...fp.rooms.filter(r => r.wallType !== 'railing').map(r => ({ id: r.id, label: r.label, open: r.wallType === 'open', polygon: [
        { x: r.x, z: r.z }, { x: r.x + r.width, z: r.z }, { x: r.x + r.width, z: r.z + r.depth }, { x: r.x, z: r.z + r.depth },
    ] })), ...fp.closedShapes.filter(s => !s.cutout?.enabled).flatMap(s => {
        const polygon = s.nodeIds.map(id => nodes.get(id)).filter((n): n is NonNullable<typeof n> => !!n)
        return polygon.length === s.nodeIds.length && polygon.length >= 3 ? [{ id: s.id, label: s.label ?? 'Room', open: false, polygon }] : []
    })]
}

/** Semantic connections are derived from effective openings, never from a door count. */
export function spaceTopology(fp: FloorPlanState) {
    const spaces = floorSpaces(fp), entrances = new Set<string>(), adjacency = new Map(spaces.map(s => [s.id, new Set<string>()]))
    const portals = physicalOpenings(fp).filter(f => (f.opening.type === 'door' || f.opening.type === 'opening') &&
        f.opening.width >= .6 && f.opening.sillHeight <= .02 && f.opening.height >= 1.8).map(frame => {
        const dx = frame.b.x - frame.a.x, dz = frame.b.z - frame.a.z, length = Math.hypot(dx, dz)
        const center = { x: (frame.a.x + frame.b.x) / 2, z: (frame.a.z + frame.b.z) / 2 }
        const side = (sign: number) => ({ x: center.x - dz / length * .25 * sign, z: center.z + dx / length * .25 * sign })
        const left = spaces.filter(s => containsPoint(side(1), s.polygon)), right = spaces.filter(s => containsPoint(side(-1), s.polygon))
        for (const a of left) for (const b of right) if (a.id !== b.id) { adjacency.get(a.id)!.add(b.id); adjacency.get(b.id)!.add(a.id) }
        if (!left.length || !right.length) for (const s of [...left, ...right]) entrances.add(s.id)
        return { id: frame.opening.id, center, left: left.map(s => s.id), right: right.map(s => s.id) }
    })
    const reachableFrom = (roots: Iterable<string>) => {
        const reached = new Set(roots), queue = [...reached]
        for (let i = 0; i < queue.length; i++) for (const next of adjacency.get(queue[i]) ?? []) if (!reached.has(next)) { reached.add(next); queue.push(next) }
        return reached
    }
    return { spaces, portals, adjacency, entrances, reachableFrom }
}
