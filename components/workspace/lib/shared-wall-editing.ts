import { MIN_ROOM, type EditorRoom, type FloorPlanState } from './constants'
import { roomWallEdge } from './physical-walls'

export type RoomWallSide = 'north' | 'south' | 'east' | 'west'
const sides: RoomWallSide[] = ['north', 'south', 'east', 'west']
const EPS = .001

/** Move a connected partition, including every rectangular face and coincident polygon edge. */
export function moveRoomWall(fp: FloorPlanState, roomId: string, side: RoomWallSide, target: number): FloorPlanState {
    const host = fp.rooms.find(r => r.id === roomId)
    if (!host || !Number.isFinite(target)) return fp
    const horizontal = side === 'north' || side === 'south'
    const axis = horizontal ? 'z' : 'x'
    const tangent = horizontal ? 'x' : 'z'
    const [a, b] = roomWallEdge(host, side)
    const plane = a[axis]
    const spans = [{ lo: Math.min(a[tangent], b[tangent]), hi: Math.max(a[tangent], b[tangent]) }]
    const faces: { room: EditorRoom; side: RoomWallSide }[] = []
    // Expand transitively so a long partition and several shorter adjoining rooms stay joined.
    let expanded = true
    while (expanded) {
        expanded = false
        for (const room of fp.rooms) for (const candidate of sides) {
            if ((candidate === 'north' || candidate === 'south') !== horizontal || faces.some(f => f.room.id === room.id && f.side === candidate)) continue
            const [c, d] = roomWallEdge(room, candidate)
            const lo = Math.min(c[tangent], d[tangent]), hi = Math.max(c[tangent], d[tangent])
            if (Math.abs(c[axis] - plane) > EPS || !spans.some(s => Math.min(s.hi, hi) - Math.max(s.lo, lo) > EPS)) continue
            faces.push({ room, side: candidate }); spans.push({ lo, hi }); expanded = true
        }
    }
    let min = -Infinity, max = Infinity
    // The document's lock normalizer must never restore just one face of a moved partition.
    if (faces.some(({ room }) => horizontal ? room.dimensionLock?.depth !== undefined : room.dimensionLock?.width !== undefined)) return fp
    for (const { room, side: face } of faces) {
        // Perpendicular openings must still fit after shortening their host wall.
        const required = Math.max(MIN_ROOM, ...sides.filter(s => (s === 'north' || s === 'south') !== horizontal).map(s => {
            const openings = fp.openings.filter(o => o.roomId === room.id && !o.segmentNodeIds && o.wall === s)
            return openings.length ? Math.max(...openings.map(o => o.position + o.width / 2)) - Math.min(...openings.map(o => o.position - o.width / 2)) : 0
        }))
        if (face === 'east') min = Math.max(min, room.x + required)
        if (face === 'west') max = Math.min(max, room.x + room.width - required)
        if (face === 'south') min = Math.max(min, room.z + required)
        if (face === 'north') max = Math.min(max, room.z + room.depth - required)
    }
    if (min > max) return fp
    target = Math.min(max, Math.max(min, target))
    if (Math.abs(target - plane) < 1e-8) return fp
    const rooms = fp.rooms.map(room => {
        const face = faces.find(f => f.room.id === room.id)?.side
        if (face === 'east') return { ...room, width: target - room.x }
        if (face === 'west') return { ...room, x: target, width: room.x + room.width - target }
        if (face === 'south') return { ...room, depth: target - room.z }
        if (face === 'north') return { ...room, z: target, depth: room.z + room.depth - target }
        return room
    })
    const movedNodes = new Set<string>()
    const nodes = new Map(fp.lineNodes.map(n => [n.id, n]))
    for (const seg of fp.lineSegments) for (let i = 0; i < seg.nodeIds.length; i++) {
        const c = nodes.get(seg.nodeIds[i]), d = nodes.get(seg.nodeIds[i + 1] ?? (seg.closed ? seg.nodeIds[0] : ''))
        if (!c || !d || Math.abs(c[axis] - plane) > EPS || Math.abs(d[axis] - plane) > EPS) continue
        if (spans.some(s => Math.min(s.hi, Math.max(c[tangent], d[tangent])) - Math.max(s.lo, Math.min(c[tangent], d[tangent])) > EPS)) {
            movedNodes.add(c.id); movedNodes.add(d.id)
        }
    }
    const lineNodes = fp.lineNodes.map(n => movedNodes.has(n.id) ? { ...n, [axis]: target } : n)
    const nextNodes = new Map(lineNodes.map(n => [n.id, n]))
    // Never shorten a polygon-hosted opening's edge below its width.
    if (fp.openings.some(o => {
        if (!o.segmentNodeIds) return false
        const c = nextNodes.get(o.segmentNodeIds[0]), d = nextNodes.get(o.segmentNodeIds[1])
        return c && d && Math.hypot(d.x - c.x, d.z - c.z) + EPS < o.width
    })) return fp
    const openings = fp.openings.map(o => {
        if (o.segmentNodeIds) {
            const c = nextNodes.get(o.segmentNodeIds[0]), d = nextNodes.get(o.segmentNodeIds[1])
            const oldC = nodes.get(o.segmentNodeIds[0]), oldD = nodes.get(o.segmentNodeIds[1])
            if (!c || !d || !oldC || !oldD || c === oldC && d === oldD) return o
            const length = Math.hypot(d.x - c.x, d.z - c.z), oldLength = Math.hypot(oldD.x - oldC.x, oldD.z - oldC.z)
            const t = o.segmentT ?? o.position / Math.max(EPS, oldLength)
            return { ...o, segmentT: Math.min(1 - o.width / (2 * length), Math.max(o.width / (2 * length), t)) }
        }
        const oldRoom = fp.rooms.find(r => r.id === o.roomId), room = rooms.find(r => r.id === o.roomId)
        if (!oldRoom || !room || oldRoom === room) return o
        const h = o.wall === 'north' || o.wall === 'south'
        const origin = h ? 'x' : 'z', length = h ? room.width : room.depth
        const siblings = fp.openings.filter(other => !other.segmentNodeIds && other.roomId === o.roomId && other.wall === o.wall)
        const low = Math.min(...siblings.map(other => other.position - other.width / 2))
        const high = Math.max(...siblings.map(other => other.position + other.width / 2))
        const shift = Math.min(length - high, Math.max(-low, oldRoom[origin] - room[origin]))
        const position = o.position + shift
        return { ...o, position }
    })
    return { ...fp, rooms, openings, lineNodes }
}

/** Numeric resizing and corner handles use the same partition operation as wall dragging. */
export function resizeRoom(fp: FloorPlanState, roomId: string, patch: Partial<EditorRoom>): FloorPlanState {
    const original = fp.rooms.find(r => r.id === roomId)
    if (!original) return fp
    let next = fp
    if (patch.x !== undefined) next = moveRoomWall(next, roomId, 'west', patch.x)
    if (patch.z !== undefined) next = moveRoomWall(next, roomId, 'north', patch.z)
    if (patch.width !== undefined) next = moveRoomWall(next, roomId, 'east', (patch.x ?? original.x) + patch.width)
    if (patch.depth !== undefined) next = moveRoomWall(next, roomId, 'south', (patch.z ?? original.z) + patch.depth)
    const { x, z, width, depth, ...properties } = patch
    void x; void z; void width; void depth
    return Object.keys(properties).length ? { ...next, rooms: next.rooms.map(r => r.id === roomId ? { ...r, ...properties } : r) } : next
}
