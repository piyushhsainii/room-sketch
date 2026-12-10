import type { Floor } from '@/components/workspace/lib/floor-data'
import { furniture, pointInPolygon, zones } from './scene-inspection'

type Point = { x: number; z: number }
const span = (points: Point[], angle: number) => {
    const project = points.map(p => p.x * Math.cos(angle) + p.z * Math.sin(angle))
    return Math.max(...project) - Math.min(...project)
}

// Compare edge-aligned bounding rectangles so a rotated room is not mistaken for a wide room.
function roomSize(points: Point[]) {
    return points.map((p, i) => {
        const q = points[(i + 1) % points.length], angle = Math.atan2(q.z - p.z, q.x - p.x)
        return [span(points, angle), span(points, angle + Math.PI / 2)]
    }).sort((a, b) => a[0] * a[1] - b[0] * b[1])[0]
}

export function reviewRoomProportions(floor: Floor) {
    const items = furniture(floor.state)
    return zones(floor.state).flatMap(room => {
        const size = roomSize(room.polygon)
        if (!size || Math.min(...size) <= 0) return []
        const short = Math.min(...size), long = Math.max(...size), ratio = long / short
        const use = /\b(phone|focus|call|booth)\b/i.test(room.name) ? { name: 'phone/focus', width: 1.3, ratio: 2.5 } :
            /\b(office|work|study)\b/i.test(room.name) ? { name: 'office/work', width: 1.8, ratio: 3 } :
            /\b(meeting|conference|dining)\b/i.test(room.name) ? { name: 'meeting/dining', width: 2.4, ratio: 3 } :
            /\b(bedroom|living|lounge)\b/i.test(room.name) ? { name: 'bedroom/living', width: 2.1, ratio: 3.5 } : undefined
        if (!use) return [] // Corridors, storage and unlabeled spaces have different purposes.
        const base = { severity: 'review' as const, floor_id: floor.id, entity_ids: [room.id] }
        const findings = short < use.width || ratio > use.ratio ? [{ ...base, code: 'room_use_proportions',
            message: `${room.name}: bounding dimensions ${size[0].toFixed(2)} × ${size[1].toFixed(2)} m, aspect ratio ${ratio.toFixed(1)}:1 may be impractical for ${use.name} use.`,
            suggestion: 'Check clear internal width after wall thickness, door approach and an occupied furniture layout. Preserve explicit dimensions; explain fit limits or revise the activity. If inferred, revisit global scale and partition layout while preserving reference proportions and adjacency.',
            evidence: { short_side_m: short, aspect_ratio: ratio, review_width_m: use.width, advisory_only: true, polygon_bounding_estimate: true },
        }] : []
        for (const item of items.filter(i => /desk|table/.test(i.type) && pointInPolygon({ x: i.box.cx, z: i.box.cz }, room.polygon))) {
            // A conservative envelope prompt, not a clearance certification: actual position/obstructions are checked by layout rules.
            const available = span(room.polygon, item.box.rotation + Math.PI / 2)
            const pullback = /desk/.test(item.type) ? .75 : .6
            const needed = item.box.hd * 2 + pullback
            if (available + .02 >= needed) continue
            findings.push({ ...base, entity_ids: [room.id, item.id], code: 'room_furniture_clearance',
                message: `${room.name}: ${item.type} depth plus ${pullback.toFixed(2)} m working/chair allowance needs about ${needed.toFixed(2)} m; room span in that direction is ${available.toFixed(2)} m.`,
                suggestion: 'Preview the occupied chair, door swing and route. Rotate or select a suitable work surface, revise inferred geometry, or report the fit limitation while preserving explicit room measurements. This is an advisory envelope, not code compliance.',
                evidence: { short_side_m: short, aspect_ratio: ratio, review_width_m: needed, advisory_only: true, polygon_bounding_estimate: true },
            })
        }
        return findings
    })
}
