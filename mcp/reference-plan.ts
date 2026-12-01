import { z } from 'zod'
import type { DesignDocument } from './document'
import { requestedRequirementsSchema } from './design-requirements'
import { floorSpaces } from '@/components/workspace/lib/space-topology'
import { physicalOpenings, compilePhysicalWalls } from '@/components/workspace/lib/physical-walls'
import { payloadHash } from './payload-hash'

const point = z.object({ x: z.number().finite(), z: z.number().finite() }).strict()
const pixel = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).strict()
export const referencePlanSchema = z.object({
    id: z.string().min(1).max(100),
    sources: z.array(z.object({ id: z.string().min(1).max(100), sha256: z.string().regex(/^[a-f0-9]{64}$/),
        width_px: z.number().int().positive().max(20000), height_px: z.number().int().positive().max(20000) }).strict()).min(1).max(8),
    scale: z.object({ status: z.enum(['measured', 'inferred', 'conflicting']), explanation: z.string().min(1).max(1000) }).strict(),
    features: z.array(z.object({ id: z.string().min(1).max(100), source_id: z.string().min(1), floor_id: z.string().min(1),
        entity_id: z.string().min(1).optional(), kind: z.enum(['wall', 'opening', 'space', 'stair', 'dimension', 'annotation']),
        confidence: z.number().min(0).max(1), interpretation: z.enum(['confirmed', 'inferred', 'ambiguous']),
        image_points: z.array(pixel).min(1).max(100), world_points: z.array(point).min(1).max(100).optional(),
        symbol: z.string().max(120).optional(), rotation: z.number().min(-360).max(360).optional(),
        opening_type: z.enum(['door', 'window', 'opening']).optional(), tolerance_m: z.number().min(.001).max(1).default(.08),
    }).strict()).min(1).max(200),
    requirements: requestedRequirementsSchema.min(1),
}).strict().superRefine((plan, context) => {
    const sources = new Set(plan.sources.map(s => s.id)), ids = new Set<string>(), requirements = new Set<string>()
    plan.features.forEach((feature, i) => {
        if (ids.has(feature.id)) context.addIssue({ code: 'custom', path: ['features', i, 'id'], message: 'Feature IDs must be unique.' })
        ids.add(feature.id)
        if (!sources.has(feature.source_id)) context.addIssue({ code: 'custom', path: ['features', i, 'source_id'], message: 'Source image is missing.' })
    })
    plan.requirements.forEach((r, i) => {
        if (!r.id || requirements.has(r.id)) context.addIssue({ code: 'custom', path: ['requirements', i, 'id'], message: 'Reference requirements need unique stable IDs.' })
        if (r.id) requirements.add(r.id)
        if (!r.source_feature_id || !ids.has(r.source_feature_id)) context.addIssue({ code: 'custom', path: ['requirements', i, 'source_feature_id'], message: 'Link each requirement to a source feature.' })
    })
})
export type ReferencePlan = z.infer<typeof referencePlanSchema>

export function reviewReferencePlan(document: DesignDocument, plan: ReferencePlan) {
    const findings: { feature_id: string; status: 'matched' | 'unverified' | 'mismatch'; reason: string; measured_error_m?: number }[] = []
    for (const feature of plan.features) {
        const fail = (status: 'unverified' | 'mismatch', reason: string) => findings.push({ feature_id: feature.id, status, reason })
        if (feature.interpretation === 'ambiguous' || feature.confidence < .8) { fail('unverified', 'Resolve the low-confidence or ambiguous symbol before claiming a match.'); continue }
        if (feature.kind === 'annotation') continue
        if (feature.kind === 'dimension') { if (plan.scale.status !== 'measured') fail('unverified', 'Scale is inferred or conflicting.'); continue }
        const floor = document.projectFloorPlan.floors.find(f => f.id === feature.floor_id)
        if (!floor || !feature.entity_id) { fail('unverified', 'Map the source symbol to a saved entity on its floor.'); continue }
        let actual: { x: number; z: number }[] | undefined
        if (feature.kind === 'space') actual = floorSpaces(floor.state).find(s => s.id === feature.entity_id)?.polygon
        if (feature.kind === 'wall') {
            const walls = compilePhysicalWalls(floor.state).filter(w => w.owners.includes(feature.entity_id!) || w.id === feature.entity_id)
            actual = walls.flatMap(w => [w.a, w.b])
        }
        if (feature.kind === 'opening') {
            const frame = physicalOpenings(floor.state).find(f => f.opening.id === feature.entity_id)
            if (frame && feature.opening_type && frame.opening.type !== feature.opening_type) { fail('mismatch', 'Opening symbol type differs from the reference.'); continue }
            actual = frame ? [frame.a, frame.b] : undefined
        }
        if (feature.kind === 'stair') {
            const stair = floor.state.stairs.find(s => s.id === feature.entity_id)
            if (stair && feature.rotation !== undefined && Math.abs(((stair.rotation * 180 / Math.PI - feature.rotation + 540) % 360) - 180) > 1) {
                fail('mismatch', 'The uphill direction differs from the reference arrow.'); continue
            }
            if (stair) actual = [{ x: stair.x + stair.width / 2, z: stair.z + stair.depth / 2 }]
        }
        if (!actual?.length) { fail('mismatch', 'The mapped entity is missing.'); continue }
        if (!feature.world_points?.length) { fail('unverified', 'Supply calibrated world geometry for this source symbol.'); continue }
        const directed = (a: typeof actual, b: typeof actual) => Math.max(...a.map(p => Math.min(...b.map(q => Math.hypot(p.x - q.x, p.z - q.z)))))
        const error = Math.max(directed(actual, feature.world_points), directed(feature.world_points, actual))
        findings.push({ feature_id: feature.id, status: error <= feature.tolerance_m ? 'matched' : 'mismatch',
            reason: 'Compared calibrated source annotation with compiled geometry.', measured_error_m: error })
    }
    const matched = findings.length > 0 && findings.every(f => f.status === 'matched') && plan.scale.status === 'measured'
    return { status: matched ? 'annotation_match' as const : 'unverified' as const, source_manifest_hash: payloadHash(plan), findings,
        limitation: 'This compares supplied symbol annotations with geometry. It is not independent OCR or proof that the annotations correctly interpret the image.' }
}

export function referenceOverlay(plan: ReferencePlan, sourceId: string) {
    const source = plan.sources.find(s => s.id === sourceId)
    if (!source) throw new Error('Source image not found.')
    const colors = { wall: '#334155', opening: '#0891b2', space: '#059669', stair: '#7c3aed', dimension: '#c2410c', annotation: '#64748b' }
    const escape = (s: string) => s.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!)
    const features = plan.features.filter(f => f.source_id === sourceId).map(f => {
        const points = f.image_points.map(p => [p.x * source.width_px, p.y * source.height_px])
        const stroke = f.interpretation === 'ambiguous' || f.confidence < .8 ? '#dc2626' : colors[f.kind]
        return '<polyline points="' + points.map(p => p.join(',')).join(' ') + '" stroke="' + stroke + '" stroke-width="3" fill="none"/>' +
            '<circle cx="' + points[0][0] + '" cy="' + points[0][1] + '" r="4" fill="' + stroke + '"/><text x="' + (points[0][0] + 6) + '" y="' + (points[0][1] - 6) + '" font-size="14" fill="' + stroke + '">' + escape(f.id) + '</text>'
    }).join('')
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + source.width_px + '" height="' + source.height_px + '">' + features + '</svg>'
}
