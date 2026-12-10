import type { FloorPlanState } from './constants'
import { formatLength, type DisplayUnit } from './measurement-units'

type Point = { x: number; y: number }
export type LabelRect = Point & { w: number; h: number }
export type DimensionEdge = { a: Point; b: Point; metres: number }
export type PlacedDimension = DimensionEdge & { start: Point; end: Point; label: LabelRect; text: string }
const overlaps = (a: LabelRect, b: LabelRect) => a.x < b.x + b.w + 4 && a.x + a.w + 4 > b.x && a.y < b.y + b.h + 4 && a.y + a.h + 4 > b.y

/** Each rectangular room gets two dimensions; polygon walls include the closing edge. */
export function measurementEdges(fp: FloorPlanState, project: (x: number, z: number) => Point): DimensionEdge[] {
    const edges: DimensionEdge[] = []
    const seen = new Set<string>()
    const add = (a: { x: number; z: number }, b: { x: number; z: number }) => {
        const key = [a, b].map(p => `${p.x.toFixed(4)},${p.z.toFixed(4)}`).sort().join('|')
        const metres = Math.hypot(b.x - a.x, b.z - a.z)
        if (metres < 0.001 || seen.has(key)) return
        seen.add(key)
        edges.push({ a: project(a.x, a.z), b: project(b.x, b.z), metres })
    }
    for (const room of fp.rooms) {
        const a = { x: room.x, z: room.z }
        add(a, { x: room.x + room.width, z: room.z })
        add({ x: room.x, z: room.z + room.depth }, a)
    }
    const nodes = new Map(fp.lineNodes.map(n => [n.id, n]))
    for (const segment of fp.lineSegments) {
        // Do not bridge missing nodes into a fictitious measured wall.
        for (let i = 0; i < segment.nodeIds.length - (segment.closed ? 0 : 1); i++) {
            const a = nodes.get(segment.nodeIds[i])
            const b = nodes.get(segment.nodeIds[(i + 1) % segment.nodeIds.length])
            if (a && b) add(a, b)
        }
    }
    return edges
}

/** Screen-space lanes keep type readable at every zoom. Omit crowded dimensions until zoomed in. */
export function layoutDimensions(edges: DimensionEdge[], unit: DisplayUnit, measure: (text: string) => number,
    width: number, height: number, obstacles: LabelRect[] = []): PlacedDimension[] {
    const occupied = [...obstacles]
    const result: PlacedDimension[] = []
    for (const edge of edges) {
        const dx = edge.b.x - edge.a.x, dy = edge.b.y - edge.a.y
        const length = Math.hypot(dx, dy)
        if (length < 24) continue
        const text = formatLength(edge.metres, unit)
        const w = measure(text) + 16, h = 24
        const nx = dy / length, ny = -dx / length
        for (const offset of [22, 50, 78, -22, -50, -78]) {
            const start = { x: edge.a.x + nx * offset, y: edge.a.y + ny * offset }
            const end = { x: edge.b.x + nx * offset, y: edge.b.y + ny * offset }
            const label = { x: (start.x + end.x - w) / 2, y: (start.y + end.y - h) / 2, w, h }
            if (label.x < 4 || label.y < 4 || label.x + w > width - 4 || label.y + h > height - 4) continue
            if (occupied.some(rect => overlaps(label, rect))) continue
            occupied.push(label)
            result.push({ ...edge, start, end, label, text })
            break
        }
    }
    return result
}

export function drawMeasurements(ctx: CanvasRenderingContext2D, fp: FloorPlanState, unit: DisplayUnit,
    project: (x: number, z: number) => Point, obstacles: LabelRect[]) {
    ctx.save()
    ctx.font = '600 13px system-ui'
    const dimensions = layoutDimensions(measurementEdges(fp, project), unit, text => ctx.measureText(text).width,
        ctx.canvas.width, ctx.canvas.height, obstacles)
    ctx.strokeStyle = '#334155'
    ctx.lineWidth = 1
    ctx.setLineDash([])
    for (const d of dimensions) {
        ctx.beginPath()
        ctx.moveTo(d.a.x, d.a.y); ctx.lineTo(d.start.x, d.start.y)
        ctx.moveTo(d.b.x, d.b.y); ctx.lineTo(d.end.x, d.end.y)
        ctx.moveTo(d.start.x, d.start.y); ctx.lineTo(d.end.x, d.end.y)
        for (const p of [d.start, d.end]) { ctx.moveTo(p.x - 3, p.y + 3); ctx.lineTo(p.x + 3, p.y - 3) }
        ctx.stroke()
    }
    // Paint all opaque labels last so extension lines cannot run through text.
    for (const { label, text } of dimensions) {
        ctx.fillStyle = '#fff'
        ctx.fillRect(label.x, label.y, label.w, label.h)
        ctx.strokeStyle = '#cbd5e1'
        ctx.strokeRect(label.x, label.y, label.w, label.h)
        ctx.fillStyle = '#0f172a'
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillText(text, label.x + label.w / 2, label.y + label.h / 2)
    }
    ctx.restore()
}
