import type { EditorRoom, FloorPlanState } from './constants'
import { outdoorFootprint, type OutdoorAnchor, type PlacedOutdoorObject } from './outdoor-constants'

export type Side = Extract<OutdoorAnchor, { kind: 'facade' }>['side']

export function facadePoint(room: EditorRoom, side: Side, position: number) {
    switch (side) {
        case 'north': return { x: room.x + position, z: room.z, nx: 0, nz: -1, rotation: Math.PI }
        case 'south': return { x: room.x + position, z: room.z + room.depth, nx: 0, nz: 1, rotation: 0 }
        case 'west': return { x: room.x, z: room.z + position, nx: -1, nz: 0, rotation: -Math.PI / 2 }
        case 'east': return { x: room.x + room.width, z: room.z + position, nx: 1, nz: 0, rotation: Math.PI / 2 }
    }
}

type ResolvedAnchor = { x: number; z: number; y: number; rotation: number; from: { x: number; z: number } }

export function previewOutdoorAnchor(tool: string, point: { x: number; z: number } | null, floor: FloorPlanState) {
    const type = tool === 'outdoor-awning' ? 'awning' : tool === 'outdoor-patio_umbrella' ? 'patio_umbrella' :
        tool === 'outdoor-patio_set' ? 'patio_set' : undefined
    if (!type || !point) return
    const object = snapOutdoorObject({ id: '', type, ...point, rotation: 0, scale: 1 }, floor)
    return resolveOutdoorAnchor(object, floor)
}

export function rotateOutdoorOffset(x: number, z: number, rotation: number) {
    const cos = Math.cos(rotation), sin = Math.sin(rotation)
    return { x: x * cos + z * sin, z: z * cos - x * sin }
}

export function resolveOutdoorAnchor(object: PlacedOutdoorObject, floor: FloorPlanState): ResolvedAnchor | undefined {
    const anchor = object.anchor
    if (!anchor) return
    if (anchor.kind === 'object' || anchor.kind === 'terrace') {
        const target = (floor.outdoorObjects ?? []).find(item => item.id === anchor.targetId && item.id !== object.id)
        if (!target) return
        const resolved = anchor.kind === 'object' && target.anchor?.kind === 'terrace'
            ? resolveOutdoorAnchor(target, floor) : undefined
        const x = resolved?.x ?? target.x
        const z = resolved?.z ?? target.z
        const offset = rotateOutdoorOffset(anchor.offsetX ?? 0, anchor.offsetZ ?? 0, target.rotation)
        return { x: x + offset.x, z: z + offset.z, y: 0, rotation: object.rotation, from: { x, z } }
    }
    const opening = anchor.kind === 'opening' ? floor.openings.find(item => item.id === anchor.targetId && !item.segmentNodeIds) : undefined
    const room = floor.rooms.find(item => item.id === (anchor.kind === 'facade' ? anchor.targetId : opening?.roomId))
    if (!room) return
    const side = anchor.kind === 'facade' ? anchor.side : opening?.wall
    const position = anchor.kind === 'facade' ? anchor.position : opening?.position
    if (!side || position === undefined) return
    const from = facadePoint(room, side, position)
    const offset = object.type === 'awning' ? outdoorFootprint(object).d * object.scale / 2 : 0
    const y = opening ? opening.sillHeight + opening.height + 0.12 : floor.roomHeight - 0.24
    return { x: from.x + from.nx * offset, z: from.z + from.nz * offset, y, rotation: from.rotation, from }
}

export function snapOutdoorObject(object: PlacedOutdoorObject, floor: FloorPlanState): PlacedOutdoorObject {
    const candidates: OutdoorAnchor[] = []
    if (object.type === 'awning') {
        for (const opening of floor.openings) {
            if (!opening.segmentNodeIds && (opening.type === 'door' || opening.type === 'window'))
                candidates.push({ kind: 'opening', targetId: opening.id })
        }
        for (const room of floor.rooms) {
            for (const side of ['north', 'south', 'west', 'east'] as const) {
                const alongX = side === 'north' || side === 'south'
                const position = alongX ? object.x - room.x : object.z - room.z
                const halfWidth = outdoorFootprint(object).w * object.scale / 2
                if (position >= halfWidth && position <= (alongX ? room.width : room.depth) - halfWidth)
                    candidates.push({ kind: 'facade', targetId: room.id, side, position })
            }
        }
    }
    if (object.type === 'patio_umbrella' || object.type === 'patio_set') {
        for (const target of floor.outdoorObjects ?? []) {
            if (target.id === object.id) continue
            if (object.type === 'patio_umbrella' && target.type === 'patio_set') candidates.push({ kind: 'object', targetId: target.id })
            if (object.type === 'patio_set' && target.type === 'terrace') {
                const zone = outdoorFootprint(target), item = outdoorFootprint(object)
                const angle = object.rotation - target.rotation
                const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle))
                const marginX = (zone.w * target.scale - (c * item.w + s * item.d) * object.scale) / 2
                const marginZ = (zone.d * target.scale - (s * item.w + c * item.d) * object.scale) / 2
                if (marginX < 0 || marginZ < 0) continue
                const offset = rotateOutdoorOffset(object.x - target.x, object.z - target.z, -target.rotation)
                const offsetX = Math.max(-marginX, Math.min(marginX, offset.x))
                const offsetZ = Math.max(-marginZ, Math.min(marginZ, offset.z))
                candidates.push({ kind: 'terrace', targetId: target.id, offsetX, offsetZ })
            }
        }
    }
    let closest = object.type === 'awning' ? 0.85 : 0.5
    let result = { ...object, anchor: undefined } as PlacedOutdoorObject
    for (const anchor of candidates) {
        const resolved = resolveOutdoorAnchor({ ...object, anchor }, floor)
        if (!resolved) continue
        const point = object.type === 'awning' ? resolved.from : resolved
        const distance = Math.hypot(object.x - point.x, object.z - point.z)
        if (distance >= closest) continue
        closest = distance
        result = { ...object, anchor, x: resolved.x, z: resolved.z, rotation: resolved.rotation }
    }
    return result
}

export function positionedOutdoorObjects(floor: FloorPlanState) {
    return (floor.outdoorObjects ?? []).map(object => {
        const anchor = resolveOutdoorAnchor(object, floor)
        return anchor ? { ...object, x: anchor.x, z: anchor.z, rotation: anchor.rotation } : object
    })
}
