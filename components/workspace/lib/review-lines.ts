import type { Overlay } from './design-review'
import type { Point } from './design-geometry'
import { corners } from './design-geometry'

export function reviewLines(overlay: Overlay) {
    const marks = new Map<string, number[]>()
    function line(color: string, points: Point[], closed = true, y = .06) {
        const positions = marks.get(color) ?? []
        for (let i = 1; i < points.length + Number(closed); i++) {
            const a = points[i-1], b = points[i % points.length]
            positions.push(a.x, y, a.z, b.x, y, b.z)
        }
        marks.set(color, positions)
    }
    for (const zone of overlay.zones) line(zone.blocked ? '#d97706' : '#0d9488', zone.polygon)
    for (const item of overlay.obstacles) {
        const findings = overlay.issues.filter(i => i.ids.includes(item.id))
        if (!findings.length) continue
        const color = findings.some(i => i.severity === 'error') ? '#dc2626' : '#d97706'
        const outline = corners(item.box)
        line(color, outline, true, item.top + .02)
    }
    for (const { point, severity } of overlay.issues) {
        const { x, z } = point
        const color = severity === 'error' ? '#dc2626' : '#d97706'
        for (const d of [-.12,.12]) line(color, [{x:x-.12,z:z-d},{x:x+.12,z:z+d}], false)
    }
    if (overlay.path.length) line('#2563eb', overlay.path, false)
    return [...marks].map(([color, positions]) => ({ color, positions: new Float32Array(positions) }))
}

export function drawReview(ctx: CanvasRenderingContext2D, marks: ReturnType<typeof reviewLines>, pan: { x: number; y: number }, scale: number) {
    ctx.save()
    ctx.translate(pan.x, pan.y)
    ctx.scale(scale, scale)
    for (const { color, positions } of marks) {
        ctx.beginPath()
        for (let i = 0; i < positions.length; i += 6) {
            ctx.moveTo(positions[i], positions[i+2])
            ctx.lineTo(positions[i+3], positions[i+5])
        }
        ctx.strokeStyle = color
        ctx.lineWidth = (color === '#2563eb' ? 4 : 2) / scale
        ctx.stroke()
    }
    ctx.restore()
}
