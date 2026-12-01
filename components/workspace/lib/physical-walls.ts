import type { EditorOpening, EditorRoom, FloorPlanState } from './constants'

export type WallPoint = { x: number; z: number }
export type PhysicalOpening = { opening: EditorOpening; a: WallPoint; b: WallPoint }
export type PhysicalWall = { id: string; a: WallPoint; b: WallPoint; thickness: number; height: number;
    owners: string[]; openings: PhysicalOpening[] }
const EPS = .001
const sides = ['north', 'east', 'south', 'west'] as const

export function roomWallEdge(room: EditorRoom, side: EditorOpening['wall']): [WallPoint, WallPoint] {
    if (side === 'north' || side === 'south') {
        const z = room.z + (side === 'south' ? room.depth : 0)
        return [{ x: room.x, z }, { x: room.x + room.width, z }]
    }
    const x = room.x + (side === 'east' ? room.width : 0)
    return [{ x, z: room.z }, { x, z: room.z + room.depth }]
}

/** Openings are world-space intervals, independent of the legacy room/segment host. */
export function physicalOpenings(fp: Pick<FloorPlanState, 'rooms' | 'openings' | 'lineNodes'>): PhysicalOpening[] {
    const nodes = new Map(fp.lineNodes.map(node => [node.id, node]))
    const rooms = new Map(fp.rooms.map(room => [room.id, room]))
    return fp.openings.flatMap(opening => {
        const room = rooms.get(opening.roomId)
        const pair = opening.segmentNodeIds
        const edge = pair ? [nodes.get(pair[0]), nodes.get(pair[1])] : room ? roomWallEdge(room, opening.wall) : []
        const [a, b] = edge
        if (!a || !b) return []
        const length = Math.hypot(b.x - a.x, b.z - a.z)
        if (length < EPS) return []
        const at = pair ? (opening.segmentT ?? opening.position / length) * length : opening.position
        const point = (offset: number) => ({ x: a.x + (b.x - a.x) / length * offset, z: a.z + (b.z - a.z) / length * offset })
        return [{ opening, a: point(at - opening.width / 2), b: point(at + opening.width / 2) }]
    })
}

/** Collinearity is essential: a door at a T junction must not cut the perpendicular wall. */
export function openingInterval(frame: PhysicalOpening, a: WallPoint, b: WallPoint): [number, number] | undefined {
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length < EPS) return
    const ux = (b.x - a.x) / length, uz = (b.z - a.z) / length
    const normal = (p: WallPoint) => Math.abs((p.x - a.x) * uz - (p.z - a.z) * ux)
    if (normal(frame.a) > EPS || normal(frame.b) > EPS) return
    const offset = (p: WallPoint) => (p.x - a.x) * ux + (p.z - a.z) * uz
    const lo = Math.max(0, Math.min(offset(frame.a), offset(frame.b)))
    const hi = Math.min(length, Math.max(offset(frame.a), offset(frame.b)))
    return hi - lo > EPS ? [lo, hi] : undefined
}

export function projectedOpenings(fp: FloorPlanState, a: WallPoint, b: WallPoint, own: (op: EditorOpening) => boolean) {
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    return physicalOpenings(fp).flatMap(frame => {
        const interval = openingInterval(frame, a, b)
        if (!interval) return []
        const [lo, hi] = interval
        return [{ ...frame.opening, position: (lo + hi) / 2, width: hi - lo, segmentT: (lo + hi) / 2 / length,
            sharedProjection: !own(frame.opening) }]
    })
}

/** Split collinear overlaps once. All checks use the same effective physical wall spans. */
export function compilePhysicalWalls(fp: FloorPlanState): PhysicalWall[] {
    const raw: Omit<PhysicalWall, 'openings'>[] = []
    for (const room of fp.rooms) {
        if (room.wallType === 'open' || room.wallType === 'railing') continue
        for (const side of sides) {
            const [a, b] = roomWallEdge(room, side)
            raw.push({ id: room.id + ':' + side, a, b, owners: [room.id], thickness: room.wallThickness ?? .15, height: fp.roomHeight })
        }
    }
    const nodes = new Map(fp.lineNodes.map(node => [node.id, node]))
    for (const segment of fp.lineSegments) {
        if (segment.wallType === 'open' || segment.wallType === 'railing') continue
        for (let i = 0; i < segment.nodeIds.length; i++) {
            const a = nodes.get(segment.nodeIds[i]), b = nodes.get(segment.nodeIds[i + 1] ?? (segment.closed ? segment.nodeIds[0] : ''))
            if (a && b) raw.push({ id: segment.id, a, b, owners: [segment.id], thickness: segment.thickness ?? .15, height: segment.height ?? fp.roomHeight })
        }
    }
    const groups = new Map<string, typeof raw>()
    const quantize = (n: number) => Math.round(n / EPS)
    for (const wall of raw) {
        let dx = wall.b.x - wall.a.x, dz = wall.b.z - wall.a.z
        const length = Math.hypot(dx, dz)
        if (length < EPS) continue
        dx /= length; dz /= length
        if (dx < -EPS || Math.abs(dx) <= EPS && dz < 0) { dx = -dx; dz = -dz }
        const key = [quantize(dx), quantize(dz), quantize(-dz * wall.a.x + dx * wall.a.z)].join('/')
        const group = groups.get(key) ?? []; group.push(wall); groups.set(key, group)
    }
    const frames = physicalOpenings(fp), result: PhysicalWall[] = []
    for (const group of groups.values()) {
        const origin = group[0].a, end = group[0].b, length = Math.hypot(end.x - origin.x, end.z - origin.z)
        const ux = (end.x - origin.x) / length, uz = (end.z - origin.z) / length
        const at = (p: WallPoint) => (p.x - origin.x) * ux + (p.z - origin.z) * uz
        const spans = group.map(wall => ({ wall, lo: Math.min(at(wall.a), at(wall.b)), hi: Math.max(at(wall.a), at(wall.b)) }))
        const stops = [...new Set(spans.flatMap(s => [s.lo, s.hi]).map(n => Math.round(n / EPS) * EPS))].sort((a, b) => a - b)
        for (let i = 1; i < stops.length; i++) {
            const lo = stops[i - 1], hi = stops[i], mid = (lo + hi) / 2
            const covering = spans.filter(s => s.lo <= mid && s.hi >= mid)
            if (!covering.length || hi - lo < EPS) continue
            const point = (t: number) => ({ x: origin.x + ux * t, z: origin.z + uz * t })
            const a = point(lo), b = point(hi)
            result.push({ id: covering[0].wall.id, a, b, owners: [...new Set(covering.flatMap(s => s.wall.owners))],
                thickness: Math.max(...covering.map(s => s.wall.thickness)), height: Math.max(...covering.map(s => s.wall.height)),
                openings: frames.filter(frame => openingInterval(frame, a, b)) })
        }
    }
    return result
}

/** Remaining solids at an occupied height, shared by navigation and clearance checks. */
export function solidWallSegments(fp: FloorPlanState, bodyHeight = 1.8) {
    return compilePhysicalWalls(fp).flatMap(wall => {
        const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z)
        const gaps = wall.openings.filter(f => (f.opening.type === 'door' || f.opening.type === 'opening') &&
            f.opening.sillHeight <= .02 && f.opening.height + f.opening.sillHeight >= bodyHeight)
            .flatMap(f => { const interval = openingInterval(f, wall.a, wall.b); return interval ? [interval] : [] })
            .sort((a, b) => a[0] - b[0])
        const spans: [number, number][] = []
        let cursor = 0
        for (const [lo, hi] of gaps) { if (lo > cursor + EPS) spans.push([cursor, lo]); cursor = Math.max(cursor, hi) }
        if (cursor < length - EPS) spans.push([cursor, length])
        const point = (t: number) => ({ x: wall.a.x + (wall.b.x - wall.a.x) * t / length, z: wall.a.z + (wall.b.z - wall.a.z) * t / length })
        return spans.map(([lo, hi]) => ({ ...wall, a: point(lo), b: point(hi) }))
    })
}

/** Vertical solid panels for export and schematic rendering, including window sills and headers. */
export function physicalWallPanels(fp: FloorPlanState) {
    return compilePhysicalWalls(fp).flatMap(wall => {
        const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z)
        const openings = wall.openings.flatMap(frame => {
            const range = openingInterval(frame, wall.a, wall.b)
            return range ? [{ ...frame, lo: range[0], hi: range[1] }] : []
        })
        const stops = [...new Set([0, length, ...openings.flatMap(o => o.opening.variant === 'opening-archway' ?
            Array.from({ length: 13 }, (_, i) => o.lo + (o.hi - o.lo) * i / 12) : [o.lo, o.hi])])].sort((a, b) => a - b)
        const result: (PhysicalWall & { bottom: number; top: number })[] = []
        for (let i = 1; i < stops.length; i++) {
            const lo = stops[i - 1], hi = stops[i], mid = (lo + hi) / 2
            if (hi - lo < EPS) continue
            const gaps = openings.filter(o => mid >= o.lo && mid <= o.hi).map(o => {
                const op = o.opening
                let top = op.sillHeight + op.height
                if (op.variant === 'opening-passage') top = wall.height
                if (op.variant === 'opening-archway') {
                    const rise = op.archRise ?? Math.min(op.width * .35, op.height * .4)
                    const t = (mid - o.lo) / (o.hi - o.lo) * 2 - 1
                    top = top - rise + Math.sqrt(Math.max(0, 1 - t * t)) * rise
                }
                return [Math.max(0, op.sillHeight), Math.min(wall.height, top)]
            }).sort((a, b) => a[0] - b[0])
            let cursor = 0
            const point = (t: number) => ({ x: wall.a.x + (wall.b.x - wall.a.x) * t / length, z: wall.a.z + (wall.b.z - wall.a.z) * t / length })
            const add = (bottom: number, top: number) => { if (top - bottom > EPS) result.push({ ...wall, a: point(lo), b: point(hi), bottom, top }) }
            for (const [bottom, top] of gaps) { if (bottom > cursor) add(cursor, bottom); cursor = Math.max(cursor, top) }
            add(cursor, wall.height)
        }
        return result
    })
}
