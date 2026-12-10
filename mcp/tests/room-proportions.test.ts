import { applyOperations, emptyDocument } from '../document'
import { reviewRoomProportions } from '../room-proportions'
import { reviewWorkspace, autoRepairWorkspace } from '../workspace-review'
import { inspectRequirements, requestedRequirementsSchema } from '../design-requirements'
import { referencePlanSchema, reviewReferenceScale } from '../reference-plan'

function room(label = 'Phone room', width = 1, depth = 3) {
    const source = emptyDocument(), floor_id = source.projectFloorPlan.activeFloorId
    return applyOperations(source, [{ op: 'add_room', floor_id, ref: 'room', label, x: 0, z: 0, width, depth }])
}
function reference() {
    return referencePlanSchema.parse({ id: 'plan', sources: [{ id: 'image', sha256: 'a'.repeat(64), width_px: 1000, height_px: 500 }],
        scale: { status: 'inferred', explanation: 'Estimated from a desk; no measured dimensions supplied.' },
        features: [{ id: 'office', source_id: 'image', floor_id: 'ground', kind: 'space', confidence: .9, interpretation: 'inferred',
            image_points: [{ x: 0, y: 0 }, { x: .2, y: 0 }, { x: .2, y: .4 }, { x: 0, y: .4 }],
            world_points: [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 2 }, { x: 0, z: 2 }] }],
        requirements: [{ id: 'size', source_feature_id: 'office', kind: 'dimensions', item: 'Office size', room_id: 'office', width: 2, depth: 2 }] })
}

test('narrow phone rooms get actionable advisory findings without changing explicit dimensions', () => {
    const { document, refs } = room()
    const before = structuredClone(document.projectFloorPlan.floors[0].state.rooms)
    const review = reviewWorkspace(document)
    expect(review.findings).toContainEqual(expect.objectContaining({ code: 'room_use_proportions', severity: 'review', entity_ids: [refs.room] }))
    autoRepairWorkspace(document)
    expect(document.projectFloorPlan.floors[0].state.rooms).toEqual(before)
    expect(inspectRequirements(document, undefined, [{ item: 'Explicit small room', kind: 'dimensions', room_id: refs.room, width: 1, depth: 3 }])[0].status).toBe('placed')
    expect(reviewRoomProportions(room('Corridor').document.projectFloorPlan.floors[0])).toEqual([])
    expect(reviewRoomProportions(room('Phone room', 2, 2).document.projectFloorPlan.floors[0])).toEqual([])
})

test('dimension requirements convert original units and reject empty measurement claims', () => {
    const { document, refs } = room()
    const requirements = requestedRequirementsSchema.parse([{ item: 'Original centimetres', kind: 'dimensions', room_id: refs.room, width: 100, depth: 300, unit: 'cm' }])
    expect(inspectRequirements(document, undefined, requirements)[0].status).toBe('placed')
    expect(inspectRequirements(document, undefined, [{ item: 'Feet', kind: 'dimensions', room_id: refs.room, width: 1 / .3048, depth: 3 / .3048, unit: 'ft' }])[0].status).toBe('placed')
    expect(inspectRequirements(document, undefined, [{ item: 'Empty', kind: 'dimensions', room_id: refs.room }])[0].status).toBe('unsupported')
    requirements[0].width = 150
    expect(inspectRequirements(document, undefined, requirements)[0].status).toBe('unsupported')
})

test('scale uses real pixel proportions, converts anchors and detects conflicting measurements', () => {
    const plan = reference()
    plan.scale.measurements = [{ source_id: 'image', image_points: [{ x: 0, y: 0 }, { x: .2, y: 0 }], length: 200, unit: 'cm', basis: 'explicit', description: 'Measured wall' }]
    expect(reviewReferenceScale(plan)).toMatchObject({ calibrations: [{ metres_per_pixel: .01, basis: 'explicit' }], findings: [] })
    plan.scale.measurements.push({ ...plan.scale.measurements[0], length: 300 })
    expect(reviewReferenceScale(plan).findings.some(f => /anchors disagree/.test(f.reason))).toBe(true)
    plan.scale.measurements[0].image_points[1] = { x: 0, y: 0 }
    expect(referencePlanSchema.safeParse(plan).success).toBe(false)
})

test('outlines must share global scale and retain aspect ratios even without explicit anchors', () => {
    const plan = reference()
    expect(reviewReferenceScale(plan).findings).toEqual([])
    plan.features.push({ ...structuredClone(plan.features[0]), id: 'second', world_points: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }] })
    expect(reviewReferenceScale(plan).findings.some(f => f.status === 'mismatch')).toBe(true)
    plan.features = [plan.features[0]]
    plan.features[0].world_points![1].x = 1; plan.features[0].world_points![2].x = 1
    expect(reviewReferenceScale(plan).findings.some(f => f.feature_id === 'office')).toBe(true)
})

test('inferred scale is visible in ordinary workspace preview findings', () => {
    const { document } = room(), plan = reference()
    document.projectFloorPlan.referencePlan = { manifest: plan, manifestHash: 'test' }
    expect(reviewWorkspace(document).findings.some(f => f.code === 'reference_scale_uncertain')).toBe(true)
})

test('desk working envelope is checked against room span along its depth direction', () => {
    const { document } = room('Office', 3, 1.4), floor_id = document.projectFloorPlan.activeFloorId
    const placed = applyOperations(document, [{ op: 'place_furniture', floor_id, ref: 'desk', asset_id: 'desk', x: 1.5, z: .7, width: 1.2, depth: .8, height: .75, rotation: 0 }])
    expect(reviewRoomProportions(placed.document.projectFloorPlan.floors[0]).some(f => f.code === 'room_furniture_clearance')).toBe(true)
})
