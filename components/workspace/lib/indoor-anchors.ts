import type { FloorPlanState } from './constants'
import { CUSTOM_ASSETS, isCustomAsset } from './custom-furniture'
import { FURNITURE_MODELS } from '../mesh/furniture-model-registry'
import { getFurnitureFootprintFor, type PlacedFurniture } from './furniture-constants'
import { facadePoint, rotateOutdoorOffset } from './outdoor-anchors'

export type IndoorAnchor =
    | { kind: 'surface' | 'underside'; targetId: string; offsetX?: number; offsetZ?: number; offsetY?: number }
    | { kind: 'room_edge'; targetId: string; side: 'north' | 'south' | 'east' | 'west'; position: number; level: 'wall' | 'baseboard' | 'cove'; offsetY?: number }

export function furnitureHeight(item: PlacedFurniture) {
    const native = isCustomAsset(item.type) ? CUSTOM_ASSETS[item.type].size[1] : FURNITURE_MODELS[item.type]?.nativeSize?.[1]
    return (item.targetHeight ?? native ?? .75) * (item.scale ?? 1)
}

export function resolveIndoorAnchor(anchor: IndoorAnchor, fp: FloorPlanState, seen = new Set<string>()):
    { x: number; z: number; y: number; rotation: number } | undefined {
    if (anchor.kind === 'room_edge') {
        const room = fp.rooms.find(item => item.id === anchor.targetId)
        if (!room) return
        const span = anchor.side === 'north' || anchor.side === 'south' ? room.width : room.depth
        if (anchor.position < 0 || anchor.position > span) return
        const face = facadePoint(room, anchor.side, anchor.position)
        const inset = (room.wallThickness ?? .15) / 2 + .035
        const y = (anchor.level === 'cove' ? fp.roomHeight - .16 : anchor.level === 'baseboard' ? .075 : 0) + (anchor.offsetY ?? 0)
        if (y < 0 || y > fp.roomHeight) return
        return { x: face.x - face.nx * inset, z: face.z - face.nz * inset, y,
            rotation: { north: 0, south: Math.PI, west: Math.PI / 2, east: -Math.PI / 2 }[anchor.side] }
    }
    const host = fp.furniture.find(item => item.id === anchor.targetId)
    if (!host || seen.has(host.id) || seen.size >= 8) return
    const footprint = getFurnitureFootprintFor(host)
    if (Math.abs(anchor.offsetX ?? 0) > footprint.w / 2 || Math.abs(anchor.offsetZ ?? 0) > footprint.d / 2) return
    const base = host.indoorAnchor ? resolveIndoorAnchor(host.indoorAnchor, fp, new Set([...seen, host.id])) :
        { x: host.x, z: host.z, y: host.heightOffset ?? 0, rotation: 0 }
    if (!base) return
    const rotation = base.rotation + host.rotation
    const offset = rotateOutdoorOffset(anchor.offsetX ?? 0, anchor.offsetZ ?? 0, -rotation)
    const y = base.y + furnitureHeight(host) - (anchor.kind === 'underside' ? .1 : 0) + (anchor.offsetY ?? 0)
    if (y < 0 || y > fp.roomHeight) return
    return { x: base.x + offset.x, z: base.z + offset.z, y, rotation }
}

export function positionedFurniture(item: PlacedFurniture, fp: FloorPlanState): PlacedFurniture {
    const anchor = item.indoorAnchor && resolveIndoorAnchor(item.indoorAnchor, fp, new Set([item.id]))
    return anchor ? { ...item, x: anchor.x, z: anchor.z, heightOffset: anchor.y, rotation: anchor.rotation + item.rotation } : item
}
