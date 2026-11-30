import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three'
import type { EditorRoom } from './constants'

type Point = { x: number; z: number }
const EPS = 1e-8
const area = (p: Point[]) => p.reduce((sum, a, i) => { const b = p[(i + 1) % p.length]; return sum + a.x * b.z - b.x * a.z }, 0) / 2
function clip(polygon: Point[], signed: (p: Point) => number): Point[] {
    const result: Point[] = []
    polygon.forEach((p, i) => {
        const q = polygon[(i + 1) % polygon.length], a = signed(p), b = signed(q)
        if (a >= -EPS) result.push(p)
        if (a > EPS && b < -EPS || a < -EPS && b > EPS) {
            const t = a / (a - b); result.push({ x: p.x + t * (q.x - p.x), z: p.z + t * (q.z - p.z) })
        }
    })
    return result.length >= 3 && Math.abs(area(result)) > EPS ? result : []
}
function subtract(polygon: Point[], triangle: Point[]): Point[][] {
    let inside = polygon
    const result: Point[][] = []
    for (let i = 0; i < triangle.length && inside.length; i++) {
        const a = triangle[i], b = triangle[(i + 1) % triangle.length]
        const side = (p: Point) => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)
        const outside = clip(inside, p => -side(p))
        if (outside.length) result.push(outside)
        inside = clip(inside, side)
    }
    return result
}

/** Subtract openings as polygon pieces, including notches through room edges. */
export function buildSlabGeometry(room: Pick<EditorRoom, 'x' | 'z' | 'width' | 'depth'>, cutouts: Point[][] = [], inset = 0, facing: 'floor' | 'ceiling' = 'floor') {
    const x = room.x + inset, z = room.z + inset, w = room.width - 2 * inset, d = room.depth - 2 * inset
    let pieces: Point[][] = w > EPS && d > EPS ? [[{ x, z }, { x: x + w, z }, { x: x + w, z: z + d }, { x, z: z + d }]] : []
    for (const source of cutouts) {
        if (source.length < 3 || !source.every(p => Number.isFinite(p.x) && Number.isFinite(p.z))) continue
        if (Math.max(...source.map(p => p.x)) <= x || Math.min(...source.map(p => p.x)) >= x + w ||
            Math.max(...source.map(p => p.z)) <= z || Math.min(...source.map(p => p.z)) >= z + d) continue
        const points = source.map(p => ({ ...p }))
        for (const indices of ShapeUtils.triangulateShape(points.map(p => new Vector2(p.x, p.z)), [])) {
            const triangle = indices.map(i => points[i])
            if (area(triangle) < 0) triangle.reverse()
            pieces = pieces.flatMap(piece => subtract(piece, triangle))
        }
    }
    const positions: number[] = [], uv: number[] = [], cx = room.x + room.width / 2, cz = room.z + room.depth / 2
    for (const piece of pieces) for (let i = 1; i < piece.length - 1; i++) {
        const triangle = facing === 'floor' ? [piece[0], piece[i + 1], piece[i]] : [piece[0], piece[i], piece[i + 1]]
        for (const p of triangle) {
            const localZ = facing === 'floor' ? cz - p.z : p.z - cz
            positions.push(p.x - cx, localZ, 0)
            uv.push((p.x - room.x) / room.width, (localZ + room.depth / 2) / room.depth)
        }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    geometry.computeVertexNormals()
    return geometry
}
