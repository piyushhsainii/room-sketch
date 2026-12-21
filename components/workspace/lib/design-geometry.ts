import { furnitureToRect, rotRectsOverlap, type RotRect } from './collision'
import type { FloorPlanState } from './constants'
import { getFurnitureFootprintFor, type PlacedFurniture } from './furniture-constants'
import { furnitureHeight, positionedFurniture } from './indoor-anchors'
import { physicalOpenings, physicalWallPanels, type WallPoint } from './physical-walls'
import { containsPoint, floorSpaces } from './space-topology'
import { isRug } from './gaming-catalog'
import { isCurtain } from './curtain-placement'
import { seatFrontAtZero } from './furniture-transform'

export type Point = WallPoint
export type Body = { id: string; type: string; box: RotRect; bottom: number; top: number; host?: string }
export type Finding = { rule: string; severity: 'error' | 'warning'; ids: string[]; message: string; point: Point; target?: number; available?: number }
export type Zone = { id: string; kind: 'access' | 'swing'; approach?: Point; polygon: Point[]; blocked: boolean }
export type Targets = { storage: number; kitchen: number; chair: number; sofa: number; bed: number }
export const defaults: Targets = { storage: .9, kitchen: 1, chair: .75, sofa: .45, bed: .6 }

export function body(item: PlacedFurniture, fp: FloorPlanState): Body {
    const f = positionedFurniture(item, fp)
    const bottom = f.heightOffset ?? 0
    return { id: f.id, type: f.type, bottom, top: bottom + furnitureHeight(f), host: f.indoorAnchor?.targetId,
        box: furnitureToRect(f.x, f.z, f.rotation, getFurnitureFootprintFor(f)) }
}

export const floorCover = (type: string) => isRug(type) || /(^|_)rug(_|$)/.test(type)
export const centre = (b: RotRect): Point => ({ x: b.cx, z: b.cz })
export function local(b: RotRect, x: number, z: number): Point {
    const c = Math.cos(b.rotation), s = Math.sin(b.rotation)
    return { x: b.cx + x * c - z * s, z: b.cz + x * s + z * c }
}
export function corners(b: RotRect) {
    return [local(b, -b.hw, -b.hd), local(b, b.hw, -b.hd), local(b, b.hw, b.hd), local(b, -b.hw, b.hd)]
}
export function segmentBox(a: Point, b: Point, thickness: number): RotRect {
    return { cx: (a.x + b.x) / 2, cz: (a.z + b.z) / 2, hw: Math.hypot(b.x - a.x, b.z - a.z) / 2,
        hd: thickness / 2, rotation: Math.atan2(b.z - a.z, b.x - a.x) }
}
function inset(box: RotRect) {
    return { ...box, hw: Math.max(.001, box.hw - .005), hd: Math.max(.001, box.hd - .005) }
}
export function conflict(a: Body, b: Body) {
    if (a.id === b.id || a.host === b.id || b.host === a.id || floorCover(a.type) || floorCover(b.type)) return false
    if (Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom) <= .01) return false
    if (!rotRectsOverlap(inset(a.box), inset(b.box))) return false
    // Permit an edge tuck, never a chair centred inside a table.
    const chair = /chair|stool/.test(a.type) ? a : b
    const table = chair === a ? b : a
    return !(/chair|stool/.test(chair.type) && /dining_table|studio_dining|^desk$|work_surface/.test(table.type)
        && !containsPoint(centre(chair.box), corners(table.box)))
}

export function swings(frame: ReturnType<typeof physicalOpenings>[number]) {
    const { opening: op, a, b } = frame
    const variant = op.variant || 'door-swing-single'
    if (op.type !== 'door' || !(variant.startsWith('door-swing') || variant === 'door-pivot')) return []
    const box = segmentBox(a, b, 0)
    const double = variant.startsWith('door-swing-double')
    const inward = op.segmentNodeIds ? 1 : op.wall === 'north' || op.wall === 'east' ? 1 : -1
    const side = inward * (op.swingDirection === 'outward' ? -1 : 1)
    const hinges = double ? [-1, 1] : [op.flipped ? 1 : -1]
    return hinges.flatMap(sign => {
        const pivot = variant === 'door-pivot' ? Math.min(.16, op.width * .14) : 0
        const x = sign * (box.hw - pivot)
        const sector = (length: number, direction: number) => [local(box, x, 0), ...Array.from({ length: 25 }, (_, i) => {
            const angle = i * Math.PI / 48
            return local(box, x - sign * length * Math.cos(angle), direction * length * Math.sin(angle))
        })]
        return [sector(double ? box.hw : op.width - pivot, side), ...(pivot ? [sector(-pivot, side)] : [])]
    })
}

// Convex polygon SAT includes contacts between consecutive swing samples.
export function intersectsSweep(polygon: Point[], box: RotRect) {
    const rect = corners(box)
    for (const shape of [polygon, rect]) for (let i = 0; i < shape.length; i++) {
        const p = shape[i], q = shape[(i + 1) % shape.length]
        const project = (v: Point) => v.x * (p.z - q.z) + v.z * (q.x - p.x)
        const a = polygon.map(project), b = rect.map(project)
        if (Math.max(...a) <= Math.min(...b) || Math.max(...b) <= Math.min(...a)) return false
    }
    return true
}

function accessZones(item: Body, targets: Targets) {
    const { type, box } = item
    const front = (target: number, sign = 1) => ({ target, sign, box })
    if (/wardrobe|bookcase|cabinet_tall|cabinet_fluted/.test(type)) return [front(targets.storage)]
    if (type === 'shoe_rack') return [front(targets.storage, -1)]
    if (/fridge|dishwasher|kitchen_(cabinet_base|stove|sink|island)/.test(type)) return [front(targets.kitchen)]
    if (/chair|stool/.test(type) && !/armchair/.test(type)) return [front(targets.chair, -(seatFrontAtZero(type) ?? -1))]
    if (/sofa|armchair|recliner|bean_bag|studio_dining_banquette/.test(type)) return [front(targets.sofa, (seatFrontAtZero(type) ?? -1))]
    if (/(^|_)bed(_|$)/.test(type)) return [-1, 1].map(sign => ({ sign, target: targets.bed,
        box: { ...box, hw: box.hd * .65, hd: box.hw, rotation: box.rotation + Math.PI / 2 } }))
    return []
}

export function inspectGeometry(fp: FloorPlanState, targets = defaults, clearance = .8) {
    const items = fp.furniture.filter(f => !floorCover(f.type)).map(f => body(f, fp))
    const stairs: Body[] = fp.stairs.map(s => ({ id: s.id, type: 'stairs', bottom: 0, top: fp.roomHeight,
        box: furnitureToRect(s.x + s.width / 2, s.z + s.depth / 2, -s.rotation, { w: s.width, d: s.depth }) }))
    const walls = physicalWallPanels(fp).map(panel => ({ ...panel, box: segmentBox(panel.a, panel.b, panel.thickness) }))
    const spaces = floorSpaces(fp).filter(r => !fp.rooms.some(room => room.id === r.id && room.cutout?.enabled))
    const doors = physicalOpenings(fp)
    const zones: Zone[] = [], issues: Finding[] = []
    function flag(rule: string, item: Body, message: string, other?: string, severity: Finding['severity'] = 'error') {
        issues.push({ rule, severity, ids: other ? [item.id, other] : [item.id], point: centre(item.box), message })
    }
    const obstacles = [...items, ...stairs]
    const sorted = obstacles.map(item => {
        const xs = corners(item.box).map(p => p.x)
        return { item, left: Math.min(...xs), right: Math.max(...xs) }
    }).sort((a, b) => a.left - b.left)
    for (const [i, a] of sorted.entries()) {
        for (let j = i + 1; j < sorted.length && sorted[j].left < a.right; j++) {
            const b = sorted[j].item
            if (conflict(a.item, b)) flag('collision', a.item, 'Separate the overlapping footprints.', b.id)
        }
    }
    const ground = obstacles.filter(i => i.bottom < 1.8 && i.top > .05)
    for (const item of items) {
        if (spaces.length && corners(item.box).some(p => !spaces.some(r => containsPoint(p, r.polygon)))) {
            flag('outside', item, 'Keep the footprint inside a room.', undefined, 'warning')
        }
        const hit = walls.find(w => !w.owners.includes(item.host ?? '') && w.top > item.bottom + .01 && w.bottom < item.top - .01 &&
            rotRectsOverlap(inset(item.box), w.box))
        if (hit && !isCurtain(item.type)) flag('wall', item, 'Move away from the solid wall.', hit.id)
        if (item.bottom > .6) continue
        for (const { box, target, sign } of accessZones(item, targets)) {
            const area = (d: number) => {
                const p = local(box, 0, sign * (box.hd + d / 2))
                return { ...box, cx: p.x, cz: p.z, hd: d / 2 }
            }
            const candidates = [...ground.filter(o => o.id !== item.id && o.host !== item.id),
                ...walls.filter(w => w.bottom < 1.8 && w.top > .05)]
            const blocker = (d: number) => candidates.find(o => rotRectsOverlap(inset(area(d)), o.box))
            const blocked = blocker(target)
            zones.push({ id: item.id, kind: 'access', polygon: corners(area(target)), blocked: !!blocked,
                approach: local(box, 0, sign * (box.hd + clearance / 2 + .06)) })
            if (!blocked) continue
            let lo = 0, hi = target
            for (let k = 0; k < 12; k++) {
                const mid = (lo + hi) / 2
                if (blocker(mid)) hi = mid
                else lo = mid
            }
            issues.push({ rule: 'access', severity: 'warning', ids: [item.id, blocked.id], point: centre(item.box),
                message: /chair|stool/.test(item.type) && !/armchair/.test(item.type) ? 'Allow more pullback space.' : 'Leave room to use this item.',
                target, available: Math.max(0, Math.floor((lo - .005) * 1000) / 1000) })
        }
    }
    for (const frame of doors) {
        const { opening: op } = frame
        const box = segmentBox(frame.a, frame.b, .01)
        if (op.type === 'opening' && doors.some(d => d.opening.type === 'door' &&
            Math.hypot(d.a.x-frame.a.x,d.a.z-frame.a.z) < .001 && Math.hypot(d.b.x-frame.b.x,d.b.z-frame.b.z) < .001)) continue
        const near = obstacles.filter(i => i.top > op.sillHeight + .01 && i.bottom < op.sillHeight + op.height &&
            Math.hypot(i.box.cx - box.cx, i.box.cz - box.cz) <= 2 * op.width + Math.hypot(i.box.hw, i.box.hd) + 1)
        for (const polygon of swings(frame)) {
            const hits = near.filter(i => intersectsSweep(polygon, i.box))
            zones.push({ id: op.id, kind: 'swing', polygon, blocked: hits.length > 0 })
            for (const hit of hits) flag('door_swing', hit, 'Clear the door swing.', op.id)
        }
        if (op.type === 'window') {
            for (const hit of near.filter(i => !isCurtain(i.type) && !/blind/.test(i.type) && rotRectsOverlap(i.box, { ...box, hd: .35 })))
                flag('window', hit, 'Check the window sightline and opening.', op.id, 'warning')
        } else if (op.type === 'door' || op.type === 'opening') {
            if (op.width < clearance) issues.push({ rule: 'width', ids: [op.id], point: centre(box), severity: 'warning',
                message: 'Opening below the chosen route width.', target: clearance, available: op.width })
            for (const hit of near.filter(i => rotRectsOverlap(i.box, { ...box, hd: .12 })))
                flag('threshold', hit, 'Keep the doorway clear.', op.id)
        }
    }
    return { issues, zones, spaces, doors, obstacles, walls }
}
