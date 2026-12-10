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
    scale: z.object({ status: z.enum(['measured', 'inferred', 'conflicting']), explanation: z.string().min(1).max(1000),
        measurements: z.array(z.object({ source_id: z.string().min(1), image_points: z.tuple([pixel, pixel]),
            length: z.number().finite().positive(), unit: z.enum(['m', 'cm', 'mm', 'ft', 'in']),
            basis: z.enum(['explicit', 'inferred']), description: z.string().min(1).max(240),
        }).strict()).max(32).optional(),
    }).strict(),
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
    plan.scale.measurements?.forEach((measurement, i) => {
        if (!sources.has(measurement.source_id)) context.addIssue({ code: 'custom', path: ['scale', 'measurements', i, 'source_id'], message: 'Measurement source image is missing.' })
        const [a, b] = measurement.image_points
        if (a.x === b.x && a.y === b.y) context.addIssue({ code: 'custom', path: ['scale', 'measurements', i, 'image_points'], message: 'Measurement endpoints must be distinct.' })
    })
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

/** Pixel lengths include the source aspect ratio; normalized x/y are not physical distances. */
export function reviewReferenceScale(plan: ReferencePlan) {
    const factors = { m: 1, cm: .01, mm: .001, ft: .3048, in: .0254 }
    const findings: { feature_id: string; status: 'unverified' | 'mismatch'; reason: string }[] = []
    const outlineRatios = (sourceId: string) => plan.features.filter(f => f.source_id === sourceId && f.kind === 'space' &&
        f.world_points && f.image_points.length >= 3 && f.image_points.length === f.world_points.length).flatMap(f => {
        const source = plan.sources.find(s => s.id === sourceId)!
        return f.image_points.flatMap((a, i) => {
            const j = (i + 1) % f.image_points.length, b = f.image_points[j], p = f.world_points![i], q = f.world_points![j]
            const pixels = Math.hypot((b.x - a.x) * source.width_px, (b.y - a.y) * source.height_px)
            return pixels > 1 ? [Math.hypot(q.x - p.x, q.z - p.z) / pixels] : []
        })
    })
    const calibrations = plan.sources.flatMap(source => {
        const samples = (plan.scale.measurements ?? []).filter(m => m.source_id === source.id).map(m => {
            const [a, b] = m.image_points
            return { basis: m.basis, value: m.length * factors[m.unit] / Math.hypot((b.x - a.x) * source.width_px, (b.y - a.y) * source.height_px) }
        })
        if (!samples.length) {
            const ratios = outlineRatios(source.id).sort((a, b) => a - b)
            return ratios.length ? [{ source_id: source.id, metres_per_pixel: ratios[Math.floor(ratios.length / 2)], basis: 'inferred' }] : []
        }
        const explicit = samples.filter(s => s.basis === 'explicit')
        const ordered = (explicit.length ? explicit : samples).map(s => s.value).sort((a, b) => a - b)
        const scale = ordered[Math.floor(ordered.length / 2)]
        if (samples.some(s => Math.abs(s.value / scale - 1) > .05)) findings.push({ feature_id: `scale:${source.id}`, status: 'mismatch',
            reason: 'Reference anchors disagree by more than 5%. Resolve units, endpoints or image distortion; do not rescale rooms independently.' })
        if (plan.scale.status === 'measured' && !explicit.length) findings.push({ feature_id: `scale:${source.id}`, status: 'unverified',
            reason: 'Only inferred anchors were supplied. Mark scale inferred and explain the uncertainty.' })
        return [{ source_id: source.id, metres_per_pixel: scale, basis: explicit.length ? 'explicit' : 'inferred' }]
    })
    for (const feature of plan.features) {
        // Only ordered corresponding outlines can establish proportion/scale; a symbol or two corners cannot.
        if (feature.kind !== 'space' || !feature.world_points || feature.image_points.length < 3 || feature.image_points.length !== feature.world_points.length) continue
        const source = plan.sources.find(s => s.id === feature.source_id)!
        const calibration = calibrations.find(c => c.source_id === source.id)
        const ratios = feature.image_points.flatMap((a, i) => {
            const j = (i + 1) % feature.image_points.length, b = feature.image_points[j]
            const pixels = Math.hypot((a.x - b.x) * source.width_px, (a.y - b.y) * source.height_px)
            const p = feature.world_points![i], q = feature.world_points![j]
            return pixels > 1 ? [Math.hypot(p.x - q.x, p.z - q.z) / pixels] : []
        })
        if (!ratios.length) continue
        const expected = calibration?.metres_per_pixel ?? ratios.reduce((a, b) => a + b, 0) / ratios.length
        if (ratios.some(r => Math.abs(r / expected - 1) > .08)) findings.push({ feature_id: feature.id, status: 'mismatch',
            reason: 'Room outline changes the reference proportions or calibrated scale by more than 8%. Preserve the source aspect ratio and use one scale across adjoining rooms.' })
    }
    return { calibrations, findings }
}

export function reviewReferencePlan(document: DesignDocument, plan: ReferencePlan) {
    const scaleReview = reviewReferenceScale(plan)
    const findings: { feature_id: string; status: 'matched' | 'unverified' | 'mismatch'; reason: string; measured_error_m?: number }[] = [...scaleReview.findings]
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
    return { status: matched ? 'annotation_match' as const : 'unverified' as const, source_manifest_hash: payloadHash(plan), findings, scale_review: scaleReview,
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
