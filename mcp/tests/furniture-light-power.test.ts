import { applyOperations, emptyDocument, validateDocument } from '../document'
import { operationsSchema, describeOperationShape } from '../schemas'
import { furnitureCatalog, lightCatalog } from '../catalog'
import { lightControlPosition } from '@/components/workspace/lib/light-controls'
import { getScene, getRoomSummary } from '../scene-inspection'
import { payloadHash } from '../payload-hash'
import { DESIGN_GUIDANCE } from '../design-guidance'
import { REFERENCE_FURNITURE } from '@/components/workspace/lib/reference-furniture-info'
import { projectFloorPlanToSceneJSON, sceneJSONToFloorPlanState } from '@/lib/workspace/floorPlanConvertor'
import { parseDocument } from '../document-schema'

function setup(enabled = true) {
    const source = emptyDocument(), floor_id = source.projectFloorPlan.activeFloorId
    const result = applyOperations(source, operationsSchema.parse([
        { op: 'add_room', floor_id, ref: 'room', label: 'Studio', x: 0, z: 0, width: 8, depth: 6 },
        { op: 'add_light', floor_id, ref: 'lamp', type: 'floor_lamp', anchor: { kind: 'point', x: 2, z: 2 }, intensity: 1.75, enabled },
    ]))
    return { ...result, floor_id }
}

test('MCP creates controllable native sources for every advertised fixture type', () => {
    const source = emptyDocument(), floor_id = source.projectFloorPlan.activeFloorId
    const { document } = applyOperations(source, operationsSchema.parse([
        { op: 'add_room', floor_id, ref: 'room', label: 'Room', x: 0, z: 0, width: 8, depth: 8 },
        ...lightCatalog().map(light => ({ op: 'add_light', floor_id, ref: light.id, type: light.id,
            anchor: light.anchor === 'point' ? { kind: 'point', x: 2, z: 2 } : { kind: 'room_wall', room_id: 'room', wall: 'north', position: 2 } })),
    ]))
    const fp = document.projectFloorPlan.floors[0].state
    expect(fp.lights).toHaveLength(lightCatalog().length)
    for (const light of fp.lights) expect(lightControlPosition(light, fp)).not.toBeNull()
    fp.lights[0] = { ...fp.lights[0], indoorAnchor: undefined, roomId: 'missing', wall: 'north' }
    expect(validateDocument(document)).toContainEqual(expect.objectContaining({ code: 'unresolved_light_control', severity: 'error' }))
})

test('MCP prevents furniture-only lamps from bypassing native lighting', () => {
    const source = emptyDocument(), floor_id = source.projectFloorPlan.activeFloorId
    for (const asset_id of ['lamp', 'led_strip']) {
        expect(furnitureCatalog().some(item => item.id === asset_id)).toBe(false)
        expect(() => applyOperations(source, operationsSchema.parse([
            { op: 'place_furniture', floor_id, ref: asset_id, asset_id, x: 1, z: 1, rotation: 0 },
        ]))).toThrow('Use add_light')
    }
})

test('every reference model, including the island, is discoverable with appearance knowledge', () => {
    const catalog = furnitureCatalog()
    for (const id of REFERENCE_FURNITURE) expect(catalog.find(item => item.id === id)).toMatchObject({
        id, render_family: 'reference-modern-v1', appearance: expect.any(String), resizable: true,
    })
    expect(DESIGN_GUIDANCE.furniture_models.join(' ')).toContain('kitchen_island')
    expect(DESIGN_GUIDANCE.lighting.join(' ')).toContain('clickable bulb controls')
})

test('ordinary power edits work with RGB disabled, preserve brightness and reject stale hashes', () => {
    const previous = process.env.NEXT_PUBLIC_ROOM_RGB
    process.env.NEXT_PUBLIC_ROOM_RGB = 'false'
    try {
        expect(describeOperationShape('update_light')?.fields.enabled).toMatchObject({ type: 'boolean' })
        const { document, floor_id, refs } = setup()
        const original = document.projectFloorPlan.floors[0].state.lights[0]
        const off = applyOperations(document, [{ op: 'update_light', floor_id, id: refs.lamp, expected_hash: payloadHash(original), enabled: false }]).document
        const fixture = off.projectFloorPlan.floors[0].state.lights[0]
        expect(fixture).toMatchObject({ intensity: 1.75, enabled: false })
        expect(original.enabled).toBe(true)
        expect(getScene(off, { fields: ['lights'] }).entities[0]).toMatchObject({ enabled: false, is_on: false, effective_intensity: 0, entity_hash: payloadHash(fixture) })
        expect(() => applyOperations(off, [{ op: 'update_light', floor_id, id: refs.lamp, expected_hash: payloadHash(original), enabled: true }])).toThrow('no longer matches')
        expect(() => applyOperations(off, [{ op: 'update_light', floor_id, id: refs.lamp, mode: 'rainbow' }])).toThrow('effects are disabled')
        const on = applyOperations(off, [{ op: 'update_light', floor_id, id: refs.lamp, enabled: true }]).document
        expect(getScene(on, { fields: ['lights'] }).entities[0]).toMatchObject({ enabled: true, is_on: true, effective_intensity: 1.75 })
    } finally {
        if (previous === undefined) delete process.env.NEXT_PUBLIC_ROOM_RGB
        else process.env.NEXT_PUBLIC_ROOM_RGB = previous
    }
})

test('master power is separate from fixture power and persists through native scene conversion', () => {
    const { document, floor_id, refs } = setup(false)
    const off = applyOperations(document, [{ op: 'set_scene_lighting', floor_id, lights_enabled: false }]).document
    const summary = getRoomSummary(off, refs.room)
    expect(summary.lighting).toMatchObject({ lights_enabled: false, active_count: 0 })
    const saved = parseDocument(JSON.parse(JSON.stringify(off)))
    const json = projectFloorPlanToSceneJSON(saved.projectFloorPlan, saved.sceneConfig)
    const restored = sceneJSONToFloorPlanState(JSON.parse(JSON.stringify(json)))
    expect(restored.sceneConfig.lightsEnabled).toBe(false)
    expect(restored.fp.lights[0]).toMatchObject({ enabled: false, intensity: 1.75 })
    const masterOn = applyOperations(saved, [{ op: 'set_scene_lighting', floor_id, lights_enabled: true }]).document
    expect(getScene(masterOn, { fields: ['lights'] }).entities[0]).toMatchObject({ enabled: false, is_on: false, effective_intensity: 0 })
})

test('MCP desks can enable workstation details and the island is a native placeable asset', () => {
    const { document, floor_id } = setup()
    const result = applyOperations(document, operationsSchema.parse([
        { op: 'place_furniture', floor_id, ref: 'desk', asset_id: 'desk', x: 3, z: 4, rotation: 0, workstation: true },
        { op: 'place_furniture', floor_id, ref: 'island', asset_id: 'kitchen_island', x: 5, z: 2, rotation: 90, width: 2, depth: .85 },
    ]))
    const desk = result.document.projectFloorPlan.floors[0].state.furniture[0]
    expect(desk.workstation).toBe(true)
    expect(result.document.projectFloorPlan.floors[0].state.furniture[1]).toMatchObject({ type: 'kitchen_island' })
    const edited = applyOperations(result.document, [{ op: 'move_furniture', floor_id, id: result.refs.desk, expected_hash: payloadHash(desk), workstation: false }]).document
    expect(edited.projectFloorPlan.floors[0].state.furniture[0].workstation).toBe(false)
})
