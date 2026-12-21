import type { FloorPlanState } from './constants'
import type { PlacedFurniture } from './furniture-constants'
import { physicalOpenings, roomWallEdge } from './physical-walls'

export const CURTAIN_ASSETS = [
    { type: 'curtain_linen', label: 'Open Linen Curtains', icon: 'PanelsTopLeft', category: 'decor' },
    { type: 'curtain_blackout', label: 'Blackout Curtains', icon: 'PanelsTopLeft', category: 'decor' },
] as const

export type CurtainAsset = typeof CURTAIN_ASSETS[number]['type']

export function isCurtain(type: string): type is CurtainAsset {
    return CURTAIN_ASSETS.some(asset => asset.type === type)
}

export function curtainIsOpen(type: CurtainAsset, open?: boolean): boolean {
    return open ?? (type === 'curtain_linen')
}

export function curtainDrawScale(type: CurtainAsset, open?: boolean): number {
    const drawnWidth = .52
    const closedWidth = .829
    const authoredWidth = curtainIsOpen(type) ? drawnWidth : closedWidth
    return (curtainIsOpen(type, open) ? drawnWidth : closedWidth) / authoredWidth
}

type CurtainPlacement = Pick<PlacedFurniture, 'x' | 'z' | 'rotation' | 'targetWidth' | 'targetHeight' | 'targetDepth' | 'heightOffset'>

const DEPTH = .2

export function curtainPlacement(fp: FloorPlanState, x: number, z: number, windowId?: string): CurtainPlacement | undefined {
    let closest = windowId ? Infinity : .65
    let placement: CurtainPlacement | undefined
    for (const { opening, a, b } of physicalOpenings(fp)) {
        if ((opening.type !== 'window' && opening.type !== 'opening') || opening.variant === 'window-skylight' ||
            (windowId && opening.id !== windowId) || opening.width <= 0) continue
        const room = !opening.segmentNodeIds && fp.rooms.find(item => item.id === opening.roomId)
        const segment = opening.segmentNodeIds && fp.lineSegments.find(item => item.id === opening.roomId)
        if (room && (room.wallType === 'open' || room.wallType === 'railing') ||
            segment && (segment.wallType === 'open' || segment.wallType === 'railing')) continue
        const edge = room ? roomWallEdge(room, opening.wall) : opening.segmentNodeIds?.map(id => fp.lineNodes.find(node => node.id === id))
        const [start, end] = edge ?? []
        if (!start || !end) continue

        const midX = (a.x + b.x) / 2
        const midZ = (a.z + b.z) / 2
        const dx = (b.x - a.x) / opening.width
        const dz = (b.z - a.z) / opening.width
        const along = (x - midX) * dx + (z - midZ) * dz
        const side = (z - midZ) * dx - (x - midX) * dz
        const distance = Math.hypot(side, Math.max(0, Math.abs(along) - opening.width / 2))
        if (distance >= closest) continue

        const ceiling = Math.min(fp.roomHeight, segment ? segment.height ?? fp.roomHeight : fp.roomHeight)
        const header = opening.sillHeight + opening.height
        const top = Math.min(header + .16, ceiling - .025)
        if (top < header + .055) continue

        const span = Math.min(Math.hypot(midX - start.x, midZ - start.z), Math.hypot(midX - end.x, midZ - end.z))
        const targetWidth = Math.min(opening.width + .36, 2 * (span - .025))
        if (targetWidth < opening.width) continue

        const interior = room ? (opening.wall === 'north' || opening.wall === 'east' ? 1 : -1) : side < 0 ? -1 : 1
        const thickness = (room ? room.wallThickness : segment ? segment.thickness : undefined) ?? .15
        const inset = (room ? thickness : thickness / 2) + DEPTH / 2 + .005
        placement = {
            x: midX - dz * interior * inset,
            z: midZ + dx * interior * inset,
            rotation: Math.atan2(dz * interior, dx * interior),
            targetWidth, targetDepth: DEPTH, targetHeight: top - .035, heightOffset: .035,
        }
        closest = distance
    }
    return placement
}
