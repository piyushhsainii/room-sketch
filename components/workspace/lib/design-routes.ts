import type { FloorPlanState } from './constants'
import { centre, corners, local, segmentBox, type Point, type inspectGeometry } from './design-geometry'
import { containsPoint } from './space-topology'
import { stairLandings } from './stair-landings'
import type { RotRect } from './collision'

type Geometry = ReturnType<typeof inspectGeometry>
export type Route = { id: string; label: string; status: 'clear' | 'narrow' | 'blocked' | 'unverified'
    path: Point[]; width: number; bottleneck?: Point; obstruction?: string; distance: number }
export type Query = { from?: Point; to?: Point; width: number }
export type Field = { x: number; z: number; cols: number; step: number; values: Int16Array }

function prepared(id: string, b: RotRect) {
    return { id, ...b, c: Math.cos(b.rotation), s: Math.sin(b.rotation) }
}

// One widest-path flood covers all destinations. Widths use centimetre buckets
// capped at 2 m. All costs are approximate, including the sampled bottleneck.
export function circulation(fp: FloorPlanState, g: Geometry, query: Query, floorId: string) {
    const routes: Route[] = []
    const { spaces, obstacles, walls, doors } = g
    const points = spaces.flatMap(r => r.polygon)
    if (!points.length) return { routes, note: 'Draw a room before checking circulation.' }
    const x = Math.min(...points.map(p => p.x)), z = Math.min(...points.map(p => p.z))
    const dx = Math.max(...points.map(p => p.x)) - x, dz = Math.max(...points.map(p => p.z)) - z
    const boxes = [...walls.filter(w => w.bottom < 1.8 && w.top > .05).map(w => prepared(w.id, w.box)),
        ...obstacles.filter(o => o.bottom < 1.8 && o.top > .05).map(o => prepared(o.id, o.box))]
    const holes = [...fp.rooms.filter(r => r.cutout?.enabled).map(r => corners({ cx: r.x + r.width / 2, cz: r.z + r.depth / 2, hw: r.width / 2, hd: r.depth / 2, rotation: 0 })),
        ...fp.closedShapes.filter(s => s.cutout?.enabled).map(s => s.nodeIds.flatMap(id => fp.lineNodes.find(n => n.id === id) ?? []))]
    // Keep the whole traveller disc away from voids, even when no railing was drawn.
    holes.forEach((polygon, i) => polygon.forEach((p,j) =>
        boxes.push(prepared('cutout-' + i, segmentBox(p, polygon[(j+1)%polygon.length], .001)))))
    const step = dx * dz <= 240 ? .1 : .2
    const cols = Math.ceil(dx / step) + 1, rows = Math.ceil(dz / step) + 1, n = cols * rows
    if (!Number.isFinite(n) || n > 100000 || n * (boxes.length + points.length + holes.reduce((v,h) => v+h.length,0)) > 24000000)
        return { routes, note: 'Route analysis limit reached. Use a smaller floor.' }
    const values = new Int16Array(n).fill(-1)
    const field: Field = { x, z, cols, step, values }
    const point = (i: number) => ({ x: x + i % cols * step, z: z + Math.floor(i / cols) * step })
    const index = (p: Point) => Math.round((p.x - x) / step) + cols * Math.round((p.z - z) / step)
    const inside = (p: Point) => spaces.some(r => containsPoint(p, r.polygon)) && !holes.some(h => containsPoint(p, h))
    function gap(p: Point) {
        let best = 1, id: string | undefined
        for (const b of boxes) {
            const a = p.x - b.cx, d = p.z - b.cz
            const u = Math.max(0, Math.abs(a * b.c + d * b.s) - b.hw)
            const v = Math.max(0, Math.abs(d * b.c - a * b.s) - b.hd)
            const distance = u * u + v * v
            if (distance < best) { best = distance; id = b.id }
        }
        return { cm: Math.floor(Math.sqrt(best) * 200 + 1e-6), id }
    }
    const targets = spaces.map(r => {
        const xs = r.polygon.map(p => p.x), zs = r.polygon.map(p => p.z)
        return { ...r, x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, index: -1, cost: Infinity }
    })
    for (let i = 0; i < n; i++) {
        const p = point(i)
        if (!inside(p)) continue
        values[i] = gap(p).cm
        if (values[i] < 40) continue
        for (const t of targets) {
            const cost = (p.x-t.x)**2 + (p.z-t.z)**2 + (values[i] < query.width * 100 ? dx*dx+dz*dz+1 : 0)
            if (cost < t.cost && containsPoint(p, t.polygon)) { t.cost = cost; t.index = i }
        }
    }
    const starts: { p: Point; width: number; label: string }[] = []
    for (const door of doors) {
        const op = door.opening
        if (!['door','opening'].includes(op.type) || op.sillHeight > .02 || op.height < 1.8) continue
        const b = segmentBox(door.a, door.b, 0)
        const sides = [-1,1].filter(sign => inside(local(b, 0, sign * .2)))
        if (sides.length === 1) starts.push({ p: local(b, 0, sides[0] * .1), width: Math.min(op.width, gap(centre(b)).cm / 100), label: 'Exterior opening' })
    }
    const landings = fp.stairs.map(s => ({ id: s.id, incoming: s.toLevel === floorId, ...stairLandings(s, query.width / 2 + .1) }))
    for (const s of landings) if (s.incoming) starts.push({ p: s.exit, width: 2, label: 'Stair arrival' })
    const start = query.from ? { p: query.from, width: 2, label: 'Selected start' } : starts[0]
    if (!start) return { field, routes, note: 'No exterior entrance or stair arrival found. Pick a start on the map.' }
    const root = index(start.p)
    const best = new Int16Array(n), prev = new Int32Array(n).fill(-1)
    const buckets: number[][] = Array.from({ length: 201 }, () => [])
    const capacity = inside(start.p) ? Math.min(values[root], gap(start.p).cm, Math.round(start.width * 100)) : 0
    if (capacity >= 40) {
        buckets[capacity].push(root)
        best[root] = capacity
        for (let w = capacity; w >= 40; w--) {
            const queue = buckets[w]
            for (let k = 0; k < queue.length; k++) {
                const i = queue[k]
                if (best[i] !== w) continue
                for (const j of [i-1, i+1, i-cols, i+cols]) {
                    if (j < 0 || j >= n || (Math.abs(j-i) === 1 && Math.floor(i/cols) !== Math.floor(j/cols))) continue
                    const limit = Math.min(w, values[j])
                    if (limit < 40 || best[j] >= limit) continue
                    const a = point(i), b = point(j), mid = { x: (a.x+b.x)/2, z: (a.z+b.z)/2 }
                    if (!inside(mid)) continue
                    const next = Math.min(limit, gap(mid).cm)
                    if (next >= 40 && next > best[j]) { best[j] = next; prev[j] = i; buckets[next].push(j) }
                }
            }
        }
    }
    function route(id: string, label: string, end: number, exact?: Point) {
        const width = (exact && !inside(exact) ? 0 : Math.min(best[end] ?? 0, exact ? gap(exact).cm : 200)) / 100
        const path: Point[] = []
        let distance = 0, bottleneck: Point | undefined, obstruction: string | undefined
        if (width >= .4) {
            for (let i = end; i !== -1; i = prev[i]) {
                const p = point(i)
                if (i === root || best[prev[i]] > best[i]) {
                    if (!bottleneck) {
                        const parent = i === root ? p : point(prev[i])
                        const mid = { x: (p.x + parent.x) / 2, z: (p.z + parent.z) / 2 }
                        bottleneck = gap(mid).cm < values[i] ? mid : p
                    }
                }
                path.push(p)
            }
            path.reverse()
            if (exact && gap(exact).cm < best[end]) bottleneck = exact
            if (bottleneck) obstruction = gap(bottleneck).id
            distance = (path.length - 1) * step
        }
        routes.push({ id, label, width, status: width >= query.width ? 'clear' : width >= .4 ? 'narrow' : capacity < 40 ? 'unverified' : 'blocked',
            distance, path, bottleneck, obstruction })
    }
    if (query.to) route('custom', 'Selected destination', index(query.to), query.to)
    for (const t of targets) route(t.id, t.label, t.index)
    for (const s of landings) {
        const p = s.incoming ? s.exit : s.entry
        route(s.id, s.incoming ? 'Stair arrival' : 'Stair approach', index(p), p)
    }
    const access = g.zones.filter(zone => zone.kind === 'access')
    for (const zone of access.slice(0, 50)) {
        const item = obstacles.find(o => o.id === zone.id)!
        const p = zone.approach!
        route(zone.id, item.type.replaceAll('_', ' ') + ' access', index(p), p)
    }
    return { field, routes, start, note: capacity < 40 ? 'Start obstructed or outside the sampled floor. Pick another start.' : undefined }
}
