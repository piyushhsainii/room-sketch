import type { EditorOpening, EditorRoom } from './constants'

export type RoomOpening = EditorOpening & { sharedProjection?: boolean }
const opposite = { north: 'south', south: 'north', east: 'west', west: 'east' } as const

/** One saved opening cuts both room faces of a shared partition. Its leaf is rendered once. */
export function roomOpenings(room: EditorRoom, rooms: readonly EditorRoom[], openings: readonly EditorOpening[]): RoomOpening[] {
    const own = openings.filter(o => o.roomId === room.id && !o.segmentNodeIds)
    const result: RoomOpening[] = [...own]
    for (const opening of openings) {
        if (opening.roomId === room.id || opening.segmentNodeIds) continue
        const host = rooms.find(r => r.id === opening.roomId)
        if (!host) continue
        const horizontal = opening.wall === 'north' || opening.wall === 'south'
        const plane = opening.wall === 'north' ? host.z : opening.wall === 'south' ? host.z + host.depth : opening.wall === 'west' ? host.x : host.x + host.width
        const side = opposite[opening.wall]
        const targetPlane = side === 'north' ? room.z : side === 'south' ? room.z + room.depth : side === 'west' ? room.x : room.x + room.width
        if (Math.abs(plane - targetPlane) > .001) continue
        const position = (horizontal ? host.x - room.x : host.z - room.z) + opening.position
        const span = horizontal ? room.width : room.depth
        if (position - opening.width / 2 < -.001 || position + opening.width / 2 > span + .001) continue
        if (own.some(o => o.wall === side && Math.abs(o.position - position) < .001 && Math.abs(o.width - opening.width) < .001)) continue
        result.push({ ...opening, roomId: room.id, wall: side, position, sharedProjection: true })
    }
    return result
}
