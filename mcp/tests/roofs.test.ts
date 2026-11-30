import { applyOperations, emptyDocument } from '../document'
import { parseDocument } from '../document-schema'
import { completeBatchDesign } from '../design-completion'
import { inspectRequirements } from '../design-requirements'
import { buildProjectExport } from '../project-export'
import { renderSchematic } from '../preview-geometry'
import { describeOperationShape } from '../schemas'
import { parseWorkspaceBuild, stageWorkspaceBuild } from '../workspace-build'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const roof = { type: 'gable' as const, visible: true, pitch: 35, color: '#E84E37', overhang: .25 }
function fixture() {
    const source = emptyDocument(), floor_id = source.projectFloorPlan.floors[0].id
    return { ...applyOperations(source, [
        { op: 'add_room', floor_id, ref: 'room', label: 'House', x: 0, z: 0, width: 8, depth: 6 },
        { op: 'set_roof', floor_id, roof },
    ]), floor_id }
}
test('roof operation is discoverable and survives document serialization', () => {
    const { document } = fixture()
    expect(describeOperationShape('set_roof')?.required).toEqual(['floor_id', 'roof'])
    expect(parseDocument(JSON.parse(JSON.stringify(document))).projectFloorPlan.roof).toEqual(roof)
    expect(() => applyOperations(document, [{ op: 'set_roof', floor_id: document.projectFloorPlan.activeFloorId,
        roof: { ...roof, sections: [{ id: 'bad', floorId: 'missing', type: 'hip', x: 0, z: 0, width: 2, depth: 2 }] } }])).toThrow(/floor not found/)
    expect(document.projectFloorPlan.roof).toEqual(roof)
})
test('explicit none is preserved by new-build completion', () => {
    const { document, floor_id } = fixture()
    const operations = [{ op: 'set_roof' as const, floor_id, roof: { type: 'none' as const, visible: false } }]
    const changed = applyOperations(document, operations).document
    completeBatchDesign(changed, operations, false, { name: 'House', brief: { brief: 'A house' } })
    expect(changed.projectFloorPlan.roof.type).toBe('none')
})
test('requirements verify actual roof shape and color, and reject a missing compound intersection', () => {
    const { document } = fixture()
    expect(inspectRequirements(document, undefined, [{ item: 'red gabled roof' }])[0].status).toBe('placed')
    expect(inspectRequirements(document, undefined, [{ item: 'hip roof' }])[0].status).toBe('unsupported')
    expect(inspectRequirements(document, undefined, [{ item: 'blue gabled roof' }])[0].status).toBe('unsupported')
    expect(inspectRequirements(document, undefined, [{ item: 'mansard roof' }])[0].status).toBe('unsupported')
    expect(inspectRequirements(document, undefined, [{ item: 'red intersecting gabled roof' }])[0].status).toBe('unsupported')
    document.projectFloorPlan.roof.visible = false
    expect(inspectRequirements(document, undefined, [{ item: 'red gabled roof' }])[0].status).toBe('unsupported')
})
test('section floor references resolve across workspace batches', () => {
    const build = parseWorkspaceBuild(JSON.stringify({ batches: [[{ op: 'add_floor', ref: 'upper', label: 'Upstairs' }], [
        { op: 'add_room', floor_id: 'upper', ref: 'bed', label: 'Bedroom', x: 0, z: 0, width: 6, depth: 5 },
        { op: 'set_roof', floor_id: 'ground', roof: { ...roof, floorVisibility: { ground: true, upper: false }, sections: [{ id: 'upper-roof', floorId: 'upper', type: 'gable', x: 0, z: 0, width: 6, depth: 5 }] } },
    ]] }))
    const result = stageWorkspaceBuild({ name: 'House', document: emptyDocument() }, build, true)
    expect(result.document.projectFloorPlan.roof.sections?.[0].floorId).toBe(result.refs.upper)
    expect(result.document.projectFloorPlan.roof.floorVisibility).toEqual({ [result.refs.ground]: true, [result.refs.upper]: false })
    expect(parseDocument(JSON.parse(JSON.stringify(result.document))).projectFloorPlan.roof.floorVisibility).toEqual(result.document.projectFloorPlan.roof.floorVisibility)
})

test('roof visibility rejects missing host floors and persists explicit hiding', () => {
    const { document, floor_id } = fixture()
    const hidden = applyOperations(document, [{ op: 'set_roof', floor_id, roof: { ...roof, floorVisibility: { [floor_id]: false } } }]).document
    expect(hidden.projectFloorPlan.roof.floorVisibility).toEqual({ [floor_id]: false })
    expect(() => applyOperations(document, [{ op: 'set_roof', floor_id, roof: { ...roof, floorVisibility: { missing: false } } }])).toThrow('visibility floor not found')
})
test('the legacy red-gable house retains its roofs but no longer passes with a blocked stair corridor', () => {
    const build = parseWorkspaceBuild(readFileSync(resolve(__dirname, '../../examples/doraemon-house.build.json'), 'utf8'))
    const result = stageWorkspaceBuild({ name: 'Doraemon House', document: emptyDocument() }, build, true)
    expect(result.ready).toBe(false)
    expect(result.review.findings).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'room_route_blocked', severity: 'blocking' })]))
    expect(result.unresolved).toEqual([])
    expect(result.document.projectFloorPlan.floors).toHaveLength(2)
    expect(result.document.projectFloorPlan.roof.sections).toHaveLength(6)
})
test('exterior previews and GLB exports contain pitched roofs while cutaway stays open', async () => {
    const { document, floor_id } = fixture(), floor = document.projectFloorPlan.floors[0]
    expect(renderSchematic(document, floor, 'iso_3d').svg.toLowerCase()).toContain('#e84e37')
    expect(renderSchematic(document, floor, 'cutaway').svg.toLowerCase()).not.toContain('#e84e37')
    const glb = await buildProjectExport(document, 'Roof', 'glb', floor_id)
    const manifest = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString())
    expect(manifest.accessors.some((accessor: { max?: number[] }) => accessor.max?.[1] && accessor.max[1] > 4)).toBe(true)
})
