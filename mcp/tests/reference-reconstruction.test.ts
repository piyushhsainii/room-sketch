import { readFileSync } from 'node:fs'
import path from 'node:path'
import { emptyDocument, applyOperations } from '../document'
import { parseWorkspaceBuild, stageWorkspaceBuild } from '../workspace-build'
import { checkRoute } from '../routes'
import { inspectStairAccess } from '../stairs'
import { inspectRequirements } from '../design-requirements'
import { referencePlanSchema, reviewReferencePlan, referenceOverlay } from '../reference-plan'
import { physicalWallPanels, projectedOpenings } from '@/components/workspace/lib/physical-walls'
import { BoxGeometry, Mesh, MeshBasicMaterial, DoubleSide, Raycaster, Vector3 } from 'three'

function mixed() {
    const source = emptyDocument(), floor_id = source.projectFloorPlan.activeFloorId
    return applyOperations(source, [
        { op: 'add_room', floor_id, ref: 'foyer', label: 'Foyer', x: 0, z: 0, width: 4, depth: 6 },
        { op: 'add_polygon_room', floor_id, ref: 'living', label: 'Living', edge_refs: ['n', 'e', 's', 'w'],
            vertices: [{ x: 4, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 6 }, { x: 4, z: 6 }], wall_thickness: .15 },
        { op: 'add_opening', floor_id, ref: 'pass', room_id: 'foyer', type: 'opening', variant: 'opening-passage', wall: 'east', position: 3, width: 1.4, height: 2.4, sill_height: 0 },
        { op: 'add_opening', floor_id, ref: 'entry', room_id: 'foyer', type: 'door', variant: 'door-pocket', wall: 'south', position: 2, width: 1.2, height: 2.4, sill_height: 0 },
    ])
}

test('the audited house stays blocked despite its five-bed checklist', () => {
    const build = parseWorkspaceBuild(readFileSync(path.join(__dirname, 'fixtures/reference-house.build.json'), 'utf8'))
    const result = stageWorkspaceBuild({ name: 'Regression', document: emptyDocument() }, build, true)
    expect(result.ready).toBe(false)
    expect(result.requirements.every(r => r.status === 'placed')).toBe(true)
    expect(result.review.findings.some(f => /stair_.*blocked|stair_wall_intersection|room_route_blocked/.test(f.code))).toBe(true)
    expect(result.readiness.reference_verified).toBe(false)
    expect(result.entities.find(e => e.refs.includes('gfoyer'))?.label).toBe('Foyer')
})

test('navigation, projected native openings and exported solids agree on a mixed-wall passage', () => {
    const result = mixed(), fp = result.document.projectFloorPlan.floors[0].state
    expect(checkRoute(fp, { x: 2, z: 3 }, { x: 6, z: 3 }, .8).connected).toBe(true)
    const nodes = new Map(fp.lineNodes.map(n => [n.id, n]))
    const wall = fp.lineSegments.find(s => s.id === result.refs.w)!
    const projected = projectedOpenings(fp, nodes.get(wall.nodeIds[0])!, nodes.get(wall.nodeIds[1])!, () => false)
    expect(projected.some(o => o.id === result.refs.pass)).toBe(true)
    const meshes = physicalWallPanels(fp).map(panel => {
        const dx = panel.b.x - panel.a.x, dz = panel.b.z - panel.a.z
        const mesh = new Mesh(new BoxGeometry(Math.hypot(dx, dz), panel.top - panel.bottom, panel.thickness), new MeshBasicMaterial({ side: DoubleSide }))
        mesh.position.set((panel.a.x + panel.b.x) / 2, (panel.bottom + panel.top) / 2, (panel.a.z + panel.b.z) / 2)
        mesh.rotation.y = -Math.atan2(dz, dx); mesh.updateMatrixWorld(); return mesh
    })
    const hits = new Raycaster(new Vector3(3, 1.6, 3), new Vector3(1, 0, 0), 0, 2).intersectObjects(meshes)
    expect(hits).toHaveLength(0)
    const solidHits = new Raycaster(new Vector3(3, 1.6, 1), new Vector3(1, 0, 0), 0, 2).intersectObjects(meshes)
    expect(solidHits.length).toBeGreaterThan(0)
    meshes.forEach(m => { m.geometry.dispose(); (m.material as MeshBasicMaterial).dispose() })
})

test('a perpendicular partition cannot borrow a nearby door and create a phantom route', () => {
    const { document } = mixed(), fp = document.projectFloorPlan.floors[0].state
    fp.lineNodes.push({ id: 'cross-a', x: 0, z: 3 }, { id: 'cross-b', x: 8, z: 3 })
    fp.lineSegments.push({ id: 'cross', nodeIds: ['cross-a', 'cross-b'], thickness: .15, closed: false, wallType: 'solid' })
    expect(checkRoute(fp, { x: 2, z: 2 }, { x: 6, z: 4 }, .6).connected).toBe(false)
})

test('stair landing review rejects a contained flight with a blocked approach and accepts an open hall', () => {
    const source = emptyDocument(), floor_id = source.projectFloorPlan.activeFloorId
    const result = applyOperations(source, [
        { op: 'add_room', floor_id, ref: 'hall', label: 'Hall', x: 0, z: 0, width: 12, depth: 12 },
        { op: 'add_floor', ref: 'up', label: 'Up', height: 2.7 },
        { op: 'add_room', floor_id: 'up', ref: 'upper', label: 'Upper', x: 0, z: 0, width: 12, depth: 12 },
        { op: 'add_stair', floor_id, destination_floor_id: 'up', ref: 'stairs', x: 4, z: 4, width: 1.2, depth: 4, rotation: 0 },
    ])
    const [ground, upper] = result.document.projectFloorPlan.floors, stair = ground.state.stairs[0]
    expect(inspectStairAccess(stair, ground, upper).findings).toEqual([])
    ground.state.lineNodes.push({ id: 'a', x: 3, z: 3.6 }, { id: 'b', x: 7, z: 3.6 })
    ground.state.lineSegments.push({ id: 'wall', nodeIds: ['a', 'b'], thickness: .2, wallType: 'solid', closed: false })
    expect(inspectStairAccess(stair, ground, upper).findings.map(f => f.code)).toContain('stair_approach_blocked')
})

test('typed architectural requirements verify actual rooms, direct connections, dimensions and routes', () => {
    const { document, refs } = mixed(), floor_id = document.projectFloorPlan.activeFloorId
    const requirements = [
        { item: 'Two spaces', kind: 'room_count' as const, floor_id, quantity: 2, exact: true },
        { item: 'Foyer to living', kind: 'connection' as const, floor_id, room_id: refs.foyer, target_room_id: refs.living },
        { item: 'Foyer size', kind: 'dimensions' as const, room_id: refs.foyer, width: 4, depth: 6 },
        { item: 'Entrance route', kind: 'reachability' as const, floor_id, from: { x: 2, z: 3 }, to: { x: 6, z: 3 }, clearance: .8 },
    ]
    expect(inspectRequirements(document, undefined, requirements).every(r => r.status === 'placed')).toBe(true)
    expect(inspectRequirements(document, undefined, [{ ...requirements[0], quantity: 3 }])[0].status).toBe('unsupported')
    expect(inspectRequirements(document, undefined, [{ item: 'ground floor plan with four bedrooms' }])[0].status).toBe('unsupported')
})

function reference() {
    return referencePlanSchema.parse({ id: 'source-plan', sources: [{ id: 'image', sha256: 'a'.repeat(64), width_px: 800, height_px: 600 }],
        scale: { status: 'measured', explanation: 'Known dimension chain' }, features: [{ id: 'source-foyer', source_id: 'image', floor_id: 'ground',
            entity_id: 'foyer', kind: 'space', confidence: .95, interpretation: 'confirmed', image_points: [{ x: .1, y: .1 }, { x: .5, y: .7 }],
            world_points: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 6 }, { x: 0, z: 6 }] }],
        requirements: [{ id: 'foyer-dimensions', source_feature_id: 'source-foyer', kind: 'dimensions', item: 'Foyer dimensions', floor_id: 'ground', room_id: 'foyer', width: 4, depth: 6 }] })
}

test('reference overlays preserve uncertain symbols and XML safety', () => {
    const plan = reference(); plan.features[0].id = '<uncertain>'; plan.features[0].interpretation = 'ambiguous'
    const svg = referenceOverlay(plan, 'image')
    expect(svg).toContain('&lt;uncertain&gt;'); expect(svg).toContain('#dc2626')
})

test('reference annotation checks detect geometry drift and never count inferred scale as exact', () => {
    const { document, refs } = mixed(), plan = reference()
    plan.features[0].floor_id = document.projectFloorPlan.activeFloorId; plan.features[0].entity_id = refs.foyer
    expect(reviewReferencePlan(document, plan).status).toBe('annotation_match')
    document.projectFloorPlan.floors[0].state.rooms[0].width = 3.5
    expect(reviewReferencePlan(document, plan).findings[0].status).toBe('mismatch')
    plan.scale.status = 'inferred'
    expect(reviewReferencePlan(document, plan).status).toBe('unverified')
})

test('saved source requirements cannot be replaced by a weaker furniture checklist', () => {
    const { document } = mixed(), plan = reference()
    const floor_id = document.projectFloorPlan.activeFloorId
    plan.features[0].floor_id = floor_id; plan.features[0].entity_id = document.projectFloorPlan.floors[0].state.rooms[0].id
    plan.requirements[0].floor_id = floor_id; plan.requirements[0].room_id = plan.features[0].entity_id
    const initial = stageWorkspaceBuild({ name: 'Test', document }, parseWorkspaceBuild(JSON.stringify({ reference_plan: plan,
        batches: [[{ op: 'update_room', floor_id, id: plan.features[0].entity_id, label: 'Foyer' }]] })), true)
    const edited = stageWorkspaceBuild({ name: 'Test', document: initial.document }, parseWorkspaceBuild(JSON.stringify({
        batches: [[{ op: 'update_room', floor_id, id: plan.features[0].entity_id, width: 3.5 }]], requested_requirements: [] })), true)
    expect(edited.requirements.some(r => r.item === 'Foyer dimensions' && r.status === 'unsupported')).toBe(true)
    expect(edited.ready).toBe(false)
    plan.requirements = [{ ...plan.requirements[0], width: 3.5 }]
    expect(() => stageWorkspaceBuild({ name: 'Test', document: initial.document }, parseWorkspaceBuild(JSON.stringify({ reference_plan: plan,
        batches: [[{ op: 'update_room', floor_id, id: plan.features[0].entity_id, label: 'Foyer' }]] })), true)).toThrow('immutable')
})

test('invalid material field combinations fail schema validation before geometry execution', () => {
    expect(() => parseWorkspaceBuild(JSON.stringify({ batches: [[{ op: 'set_room_material', floor_id: 'ground', room_id: 'r', domain: 'exterior', wall: 'south', material_id: 'paint' }]] }))).toThrow('invalid arguments')
})

test('an activity-zone label can be added without inventing enclosing walls', () => {
    const source = emptyDocument(), floor_id = source.projectFloorPlan.activeFloorId
    const { document } = applyOperations(source, [{ op: 'add_room', floor_id, ref: 'zone', label: 'Foyer',
        x: 0, z: 0, width: 5, depth: 5, wall_type: 'open' }])
    expect(document.projectFloorPlan.floors[0].state.rooms[0].wallType).toBe('open')
    expect(physicalWallPanels(document.projectFloorPlan.floors[0].state)).toEqual([])
})
