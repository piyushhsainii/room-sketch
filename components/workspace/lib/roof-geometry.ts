import type { Floor, RoofConfig, RoofSection } from './floor-data'
import { ShapeUtils, Vector2 } from 'three'

export type RoofPoint = [number, number, number]
export type RoofFace = { points: RoofPoint[]; color: string; material: string; floorId: string; sectionId: string; kind: 'surface' | 'edge' | 'infill' }
type Point = { x: number; z: number }
type Rect = { x: number; z: number; width: number; depth: number }
type Plane = { a: number; b: number; c: number }
type Surface = { polygon: Point[]; plane: Plane; section: RoofSection; base: number; thickness: number; color: string; material: string }
const EPS = 1e-7
const overhang = (section: RoofSection) => section.overhang ?? (section.type === 'flat' ? .12 : .25)
const value = (plane: Plane, p: Point) => plane.a * p.x + plane.b * p.z + plane.c
const corners = (r: Rect): Point[] => [{ x: r.x, z: r.z }, { x: r.x + r.width, z: r.z }, { x: r.x + r.width, z: r.z + r.depth }, { x: r.x, z: r.z + r.depth }]
const area = (p: Point[]) => Math.abs(p.reduce((sum, a, i) => { const b = p[(i + 1) % p.length]; return sum + a.x * b.z - b.x * a.z }, 0)) / 2

/** Convex polygon clipping. Every roof panel is a triangle or convex quad. */
function clip(polygon: Point[], signed: (p: Point) => number): Point[] {
    const result: Point[] = []
    polygon.forEach((p, i) => {
        const q = polygon[(i + 1) % polygon.length], a = signed(p), b = signed(q)
        if (a >= -EPS) result.push(p)
        if ((a > EPS && b < -EPS) || (a < -EPS && b > EPS)) {
            const t = a / (a - b)
            result.push({ x: p.x + t * (q.x - p.x), z: p.z + t * (q.z - p.z) })
        }
    })
    return result.length >= 3 && area(result) > EPS ? result : []
}
function partition(polygon: Point[], mask: Point[]) {
    let inside = polygon
    const outside: Point[][] = []
    for (let i = 0; i < mask.length && inside.length; i++) {
        const a = mask[i], b = mask[(i + 1) % mask.length]
        const side = (p: Point) => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)
        const rejected = clip(inside, p => -side(p))
        if (rejected.length) outside.push(rejected)
        inside = clip(inside, side)
    }
    return { inside, outside }
}
const expanded = (r: Rect, pad: number): Rect => ({ x: r.x - pad, z: r.z - pad, width: r.width + pad * 2, depth: r.depth + pad * 2 })
const bounds = (rooms: Rect[]): Rect => {
    const x = Math.min(...rooms.map(r => r.x)), z = Math.min(...rooms.map(r => r.z))
    return { x, z, width: Math.max(...rooms.map(r => r.x + r.width)) - x, depth: Math.max(...rooms.map(r => r.z + r.depth)) - z }
}
function footprints(floor: Floor, pad = 0): Point[][] {
    const result = floor.state.rooms.filter(room => (room.wallType ?? 'solid') === 'solid').map(room => corners(expanded(room, pad)))
    const nodes = new Map(floor.state.lineNodes.map(node => [node.id, node]))
    for (const shape of floor.state.closedShapes.filter(shape => !shape.cutout?.enabled)) {
        const points = shape.nodeIds.map(id => nodes.get(id)).filter((point): point is NonNullable<typeof point> => !!point)
        if (points.length < 3) continue
        for (const triangle of ShapeUtils.triangulateShape(points.map(p => new Vector2(p.x, p.z)), [])) {
            const polygon = triangle.map(index => ({ x: points[index].x, z: points[index].z }))
            const [a, b, c] = polygon
            if ((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x) < 0) polygon.reverse()
            result.push(polygon)
        }
    }
    return result
}

export function resolveRoofSections(roof: RoofConfig | undefined, floors: Floor[]): RoofSection[] {
    if (!roof?.visible || roof.type === 'none') return []
    if (roof.sections?.length) return roof.sections.filter(section => roof.floorVisibility?.[section.floorId] !== false)
        .map(section => ({ ...roof, ...section, sections: undefined } as RoofSection))
    return floors.filter(floor => roof.floorVisibility?.[floor.id] !== false).flatMap(floor => {
        const points = footprints(floor).flat()
        if (!points.length) return []
        return [{ ...roof, ...bounds(points.map(p => ({ ...p, width: 0, depth: 0 }))), sections: undefined, id: `roof-${floor.id}`, floorId: floor.id } as RoofSection]
    })
}

/** Shared world-space roof mesh for WebGL, schematic review and GLB export. */
export function buildRoofFaces(roof: RoofConfig | undefined, floors: Floor[]): RoofFace[] {
    if (!roof?.visible || roof.type === 'none') return []
    const explicit = !!roof.sections?.length
    const surfaces: Surface[] = []
    const sections = resolveRoofSections(roof, floors)
    for (const section of sections) {
        const floor = floors.find(f => f.id === section.floorId)
        if (!floor || section.type === 'none') continue
        const pad = overhang(section), r = expanded(section, pad)
        const base = floor.elevation + floor.state.roomHeight + (section.heightOffset ?? 0)
        const thickness = section.thickness ?? (section.type === 'flat' ? .15 : .12)
        const color = section.color ?? (section.type === 'flat' ? '#54504B' : '#B64A35'), material = section.material ?? 'paint'
        const x = r.x, z = r.z, w = r.width, d = r.depth
        const slope = Math.tan((section.pitch ?? 30) * Math.PI / 180)
        const axis = section.ridgeAxis ?? 'x'
        const p = (x: number, z: number): Point => ({ x, z })
        const add = (polygon: Point[], a: number, b: number, c: number) => {
            let patches = [polygon]
            if (!explicit) {
                // Restrict automatic roofs to the union of room footprints, preserving courtyards.
                const masks = footprints(floor, pad)
                patches = masks.flatMap(mask => { const part = partition(polygon, mask).inside; return part.length ? [part] : [] })
            }
            const blockers = floors.filter(f => f.elevation > floor.elevation + EPS).flatMap(f => footprints(f))
            for (const blocker of blockers) patches = patches.flatMap(poly => partition(poly, blocker).outside)
            for (const polygon of patches) surfaces.push({ polygon, plane: { a, b, c: c + base + thickness }, section, base, thickness, color, material })
        }
        if (section.type === 'flat') add(corners(r), 0, 0, 0)
        else if (section.type === 'shed') {
            if (axis === 'x') add(corners(r), 0, slope, -slope * z)
            else add(corners(r), slope, 0, -slope * x)
        } else if (section.type === 'gable') {
            if (axis === 'x') {
                add([p(x, z), p(x + w, z), p(x + w, z + d / 2), p(x, z + d / 2)], 0, slope, -slope * z)
                add([p(x, z + d / 2), p(x + w, z + d / 2), p(x + w, z + d), p(x, z + d)], 0, -slope, slope * (z + d))
            } else {
                add([p(x, z), p(x + w / 2, z), p(x + w / 2, z + d), p(x, z + d)], slope, 0, -slope * x)
                add([p(x + w / 2, z), p(x + w, z), p(x + w, z + d), p(x + w / 2, z + d)], -slope, 0, slope * (x + w))
            }
        } else if (section.type === 'hip') {
            // The lower envelope of the four perimeter planes gives true equal-pitch hips.
            const planes: Plane[] = [{ a: slope, b: 0, c: -slope * x }, { a: -slope, b: 0, c: slope * (x + w) },
                { a: 0, b: slope, c: -slope * z }, { a: 0, b: -slope, c: slope * (z + d) }]
            for (const plane of planes) {
                let poly = corners(r)
                for (const other of planes) if (other !== plane) poly = clip(poly, q => value(other, q) - value(plane, q))
                if (poly.length) add(poly, plane.a, plane.b, plane.c)
            }
        }
    }
    const faces: RoofFace[] = []
    surfaces.forEach((surface, index) => {
        let polygons = [surface.polygon]
        // Retain the higher envelope: crossed gables meet at a valley rather than intersecting meshes.
        surfaces.forEach((other, j) => {
            if (index === j || other.section.floorId !== surface.section.floorId) return
            polygons = polygons.flatMap(polygon => {
                const { outside, inside } = partition(polygon, other.polygon)
                if (inside.length) {
                    const kept = clip(inside, p => value(surface.plane, p) - value(other.plane, p) + (index < j ? EPS * 2 : -EPS * 2))
                    if (kept.length) outside.push(kept)
                }
                return outside
            })
        })
        const add = (points: RoofPoint[], kind: RoofFace['kind']) => faces.push({ points, kind, color: surface.color, material: surface.material, floorId: surface.section.floorId, sectionId: surface.section.id })
        for (const polygon of polygons) {
            const top = polygon.map(p => [p.x, value(surface.plane, p), p.z] as RoofPoint)
            add(top, 'surface')
            add(top.map(([x, y, z]) => [x, y - surface.thickness, z] as RoofPoint).reverse(), 'edge')
            polygon.forEach((p, i) => {
                const j = (i + 1) % polygon.length, q = polygon[j]
                add([top[i], top[j], [q.x, top[j][1] - surface.thickness, q.z], [p.x, top[i][1] - surface.thickness, p.z]], 'edge')
                const parapet = surface.section.type === 'flat' ? surface.section.parapet ?? 0 : 0
                const r = expanded(surface.section, overhang(surface.section))
                const boundary = Math.abs(p.x - q.x) < EPS && (Math.abs(p.x - r.x) < EPS || Math.abs(p.x - r.x - r.width) < EPS) ||
                    Math.abs(p.z - q.z) < EPS && (Math.abs(p.z - r.z) < EPS || Math.abs(p.z - r.z - r.depth) < EPS)
                if (parapet > 0 && boundary) add([top[i], top[j], [q.x, top[j][1] + parapet, q.z], [p.x, top[i][1] + parapet, p.z]], 'edge')
            })
        }
    })
    // Infill at exposed gable/shed ends, at the wall line (inside the overhang).
    for (const section of sections) {
        if (section.type !== 'gable' && section.type !== 'shed') continue
        const floor = floors.find(f => f.id === section.floorId)
        if (!floor) continue
        const base = floor.elevation + floor.state.roomHeight + (section.heightOffset ?? 0)
        const axis = section.ridgeAxis ?? 'x', pad = overhang(section)
        const slope = Math.tan((section.pitch ?? 30) * Math.PI / 180)
        for (const end of [0, 1]) {
            const x = section.x + (axis === 'x' ? section.width * end : 0)
            const z = section.z + (axis === 'z' ? section.depth * end : 0)
            const span = axis === 'x' ? section.depth : section.width
            const points: RoofPoint[] = axis === 'x' ? [[x, base, z], [x, base, z + span]] : [[x, base, z], [x + span, base, z]]
            if (section.type === 'gable') {
                const eave = base + pad * slope
                points.push(axis === 'x' ? [x, eave, z + span] : [x + span, eave, z])
                points.push(axis === 'x' ? [x, base + (span / 2 + pad) * slope, z + span / 2] : [x + span / 2, base + (span / 2 + pad) * slope, z])
                points.push(axis === 'x' ? [x, eave, z] : [x, eave, z])
            } else {
                points.push(axis === 'x' ? [x, base + (span + pad) * slope, z + span] : [x + span, base + (span + pad) * slope, z])
                points.push([x, base + pad * slope, z])
            }
            // Do not add an end wall through an upper storey or another roof volume.
            const midpoint = { x: axis === 'x' ? x : x + span / 2, z: axis === 'x' ? z + span / 2 : z }
            const covered = floors.some(f => f.elevation > floor.elevation && f.state.rooms.some(r => midpoint.x > r.x - .01 && midpoint.x < r.x + r.width + .01 && midpoint.z > r.z - .01 && midpoint.z < r.z + r.depth + .01)) ||
                sections.some(s => s.id !== section.id && s.floorId === section.floorId && midpoint.x > s.x + EPS && midpoint.x < s.x + s.width - EPS && midpoint.z > s.z + EPS && midpoint.z < s.z + s.depth - EPS)
            if (!covered) faces.push({ points, color: '#E8DDC9', material: 'paint', floorId: floor.id, sectionId: section.id, kind: 'infill' })
        }
    }
    return faces
}
