import { applyOperations, emptyDocument } from '../document'
import { completeBatchDesign, completeDesign, validateFinishes } from '../design-completion'
import { parseDocument } from '../document-schema'
import { projectFloorPlanToSceneJSON, sceneJSONToFloorPlanState } from '@/lib/workspace/floorPlanConvertor'
import { positionedOutdoorObjects, resolveOutdoorAnchor, snapOutdoorObject } from '@/components/workspace/lib/outdoor-anchors'
import { outdoorBounds } from '@/components/workspace/lib/outdoor-constants'

function cafe() {
  const source = emptyDocument()
  const floor_id = source.projectFloorPlan.activeFloorId
  return applyOperations(source, [
    { op: 'add_room', floor_id, ref: 'lounge', label: 'Coffee Lounge', x: 0, z: 0, width: 8, depth: 5 },
    { op: 'add_room', floor_id, ref: 'prep', label: 'Prep Kitchen', x: 8, z: 0, width: 3, depth: 5 },
    { op: 'add_room', floor_id, ref: 'wc', label: 'Restroom', x: 8, z: 5, width: 2, depth: 2 },
    { op: 'add_opening', floor_id, ref: 'entrance', room_id: 'lounge', wall: 'south', type: 'door',
      position: 1.1, width: 1.2, height: 2.1, sill_height: 0 },
    { op: 'set_room_material', floor_id, room_id: 'lounge', domain: 'wall', material_id: 'wood' },
  ], true)
}

test('completion fills café finishes, respects explicit materials, and preserves the entrance corridor', () => {
  const { document, refs } = cafe()
  expect(validateFinishes(document)).toHaveLength(3)
  expect(document.projectFloorPlan.styleProfile).toBeUndefined()
  const completion = completeDesign(document, { brief: 'A warm coffee shop with terrace seating' }, true)
  expect(completion.profile.buildingType).toBe('cafe')
  expect(completion.diagnostics).toHaveLength(0)
  expect(completion.changes).toEqual(expect.arrayContaining([expect.stringContaining('Filled finishes')]))
  expect(document.sceneConfig.rooms).toEqual(expect.arrayContaining([
    expect.objectContaining({ roomId: refs.lounge, floorMaterial: 'wood-floor-herringbone', wallMaterial: 'wood', exteriorWallMaterial: 'brick-red' }),
    expect.objectContaining({ roomId: refs.prep, floorMaterial: 'concrete-smooth' }),
    expect.objectContaining({ roomId: refs.wc, floorMaterial: 'tiles-007-standard' }),
  ]))
  expect(document.projectFloorPlan.roof).toMatchObject({ type: 'flat', visible: true, parapet: 0.18 })
  const fp = document.projectFloorPlan.floors[0].state
  const terrace = fp.outdoorObjects.find(item => item.type === 'terrace')!
  expect(outdoorBounds(terrace).minX).toBeGreaterThan(2.2)
  expect(outdoorBounds(terrace).minZ).toBeCloseTo(6.2)
  expect(fp.outdoorObjects.filter(item => item.type === 'patio_umbrella')).toHaveLength(2)
  const snapshot = structuredClone(fp)
  completeDesign(document, { brief: 'A warm coffee shop with terrace seating' }, true)
  expect(fp).toEqual(snapshot)
})

test('completion respects material access and retains the profile, roof, finishes, and anchors through serialization', () => {
  const { document, refs } = cafe()
  completeDesign(document, { brief: 'Coffee shop with a shaded patio' }, false)
  const fp = document.projectFloorPlan.floors[0].state
  const awning = snapOutdoorObject({ id: 'awning', type: 'awning', x: 1.1, z: 5, rotation: 0, scale: 1 }, fp)
  expect(awning.anchor).toMatchObject({ kind: 'opening', targetId: refs.entrance })
  fp.outdoorObjects.push(awning)
  const parsed = parseDocument(JSON.parse(JSON.stringify(document)))
  const scene = projectFloorPlanToSceneJSON(parsed.projectFloorPlan, parsed.sceneConfig)
  const reloaded = sceneJSONToFloorPlanState(JSON.parse(JSON.stringify(scene)))
  expect(reloaded.projectFloorPlan.styleProfile).toEqual(document.projectFloorPlan.styleProfile)
  expect(reloaded.projectFloorPlan.roof).toEqual(document.projectFloorPlan.roof)
  expect(reloaded.sceneConfig.rooms[0]).toMatchObject({ exteriorWallMaterial: 'wood', baseboardColor: '#996F4E' })
  expect(reloaded.fp.lights.some(light => light.type === 'ceiling_pendant')).toBe(true)
  const mountedAwning = reloaded.fp.outdoorObjects.find(item => item.id === 'awning')!
  expect(resolveOutdoorAnchor(mountedAwning, reloaded.fp)?.y).toBeCloseTo(2.22)
  const umbrella = reloaded.fp.outdoorObjects.find(item => item.type === 'patio_umbrella')!
  const table = reloaded.fp.outdoorObjects.find(item => item.id === umbrella.anchor?.targetId)!
  const terrace = reloaded.fp.outdoorObjects.find(item => item.id === table.anchor?.targetId)!
  const initialX = umbrella.x
  terrace.x += 1
  expect(positionedOutdoorObjects(reloaded.fp).find(item => item.id === umbrella.id)?.x).toBeCloseTo(initialX + 1)
})

test('an explicit outdoor opt-out still completes a legacy-shaped interior', () => {
  const { document } = cafe()
  completeDesign(document, { brief: 'Coffee lounge', outdoor: false }, true)
  expect(document.projectFloorPlan.floors[0].state.outdoorObjects).toHaveLength(0)
  expect(validateFinishes(document)).toHaveLength(0)
})

test('an ordinary edit fills legacy finishes without adding a roof, outdoor program or fixtures', () => {
  const { document, refs } = cafe()
  const operations = [{ op: 'update_room' as const, floor_id: document.projectFloorPlan.activeFloorId, id: refs.lounge, label: 'Coffee Lounge' }]
  const edited = applyOperations(document, operations).document
  const completion = completeBatchDesign(edited, operations, false, { name: 'Legacy café' })
  expect(completion?.profile.buildingType).toBe('cafe')
  expect(validateFinishes(edited)).toHaveLength(0)
  expect(edited.projectFloorPlan.styleProfile).toBeUndefined()
  expect(edited.projectFloorPlan.roof.type).toBe('none')
  expect(edited.projectFloorPlan.floors[0].state.lights).toHaveLength(0)
  expect(edited.projectFloorPlan.floors[0].state.outdoorObjects).toHaveLength(0)
  expect(completeBatchDesign(edited, operations, false, { name: 'Legacy café' })).toBeUndefined()
})

test('decorative-only room lighting receives general coverage without duplicating accents', () => {
  const { document, refs } = cafe()
  const state = document.projectFloorPlan.floors[0].state
  state.lights.push({ id: 'accent', type: 'wall_sconce', roomId: refs.lounge, wall: 'north', position: 2,
    heightOffset: 1.6, color: '#FFD3A1', intensity: 1, castShadow: false, scale: 1 })
  completeDesign(document, { brief: 'A warm coffee lounge', outdoor: false }, true)
  expect(state.lights.filter(light => light.roomId === refs.lounge && light.type === 'wall_sconce')).toHaveLength(1)
  expect(state.lights.some(light => ['ceiling_pendant', 'ceiling_recessed'].includes(light.type) && light.x! < 8)).toBe(true)
  const count = state.lights.length
  completeDesign(document, { brief: 'A warm coffee lounge', outdoor: false }, true)
  expect(state.lights).toHaveLength(count)
})
