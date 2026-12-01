import type { DesignDocument } from './document'
import { spaceTopology, containsPoint } from '@/components/workspace/lib/space-topology'
import { physicalOpenings } from '@/components/workspace/lib/physical-walls'
import { stairLandings } from './stairs'
import { checkRoute } from './routes'

/** Mandatory floor-wide access review. Unknown entrances remain unverified, never inferred as a pass. */
export function inspectCirculation(document: DesignDocument, primaryEntrance?: string) {
    const routes: { floor_id: string; room_id: string; connected: boolean; reason: string; clearance: number }[] = []
    let verified = true
    for (const floor of document.projectFloorPlan.floors) {
        const fp = floor.state, topology = spaceTopology(fp)
        if (!topology.spaces.length) continue
        const preferred = topology.spaces.find(s => s.id === primaryEntrance)
        const roots: { x: number; z: number }[] = []
        for (const frame of physicalOpenings(fp)) {
            if (frame.opening.type !== 'door' && frame.opening.type !== 'opening') continue
            const portal = topology.portals.find(p => p.id === frame.opening.id)
            if (!portal || portal.left.length && portal.right.length) continue
            const occupants = [...portal.left, ...portal.right]
            if (preferred && !occupants.includes(preferred.id)) continue
            const length = Math.hypot(frame.b.x - frame.a.x, frame.b.z - frame.a.z)
            for (const sign of [-1, 1]) {
                const point = { x: portal.center.x - (frame.b.z - frame.a.z) / length * .55 * sign,
                    z: portal.center.z + (frame.b.x - frame.a.x) / length * .55 * sign }
                if (topology.spaces.some(s => occupants.includes(s.id) && containsPoint(point, s.polygon))) roots.push(point)
            }
        }
        const incoming = document.projectFloorPlan.floors.flatMap(source => source.state.stairs.filter(stair => stair.toLevel === floor.id))
        for (const stair of incoming) roots.push(stairLandings(stair, .41).exit)
        const navigationState = { ...fp, stairs: [...fp.stairs, ...incoming.filter(s => !fp.stairs.some(o => o.id === s.id))] }
        if (!roots.length) { verified = false; continue }
        if (topology.spaces.length > 80) { verified = false; routes.push({ floor_id: floor.id, room_id: '', connected: false, reason: 'analysis_limit', clearance: .6 }); continue }
        for (const room of topology.spaces) {
            const minX = Math.min(...room.polygon.map(p => p.x)), maxX = Math.max(...room.polygon.map(p => p.x))
            const minZ = Math.min(...room.polygon.map(p => p.z)), maxZ = Math.max(...room.polygon.map(p => p.z))
            const samples = [.5, .25, .75, .1, .9]
            const candidates = samples.flatMap(x => samples.map(z => ({ x: minX + (maxX - minX) * x, z: minZ + (maxZ - minZ) * z })))
                .filter(p => containsPoint(p, room.polygon))
            let connected = false, reason = 'no_clear_route'
            // Bound work per space and report analysis limits instead of silently passing them.
            outer: for (const root of roots.slice(0, 4)) for (const target of candidates) {
                try { const route = checkRoute(navigationState, root, target, .6); if (route.connected) { connected = true; reason = route.reason; break outer } }
                catch { reason = 'analysis_limit'; break outer }
            }
            routes.push({ floor_id: floor.id, room_id: room.id, connected, reason, clearance: .6 })
            if (!connected) verified = false
        }
    }
    return { verified, method: 'automatic_entrance_and_incoming_stair_routes', routes }
}
