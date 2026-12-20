import { existsSync } from 'node:fs'
import { MATERIAL_REGISTRY } from '@/components/workspace/lib/constants'
import { projectFloorPlanToSceneJSON, sceneJSONToFloorPlanState } from '@/lib/workspace/floorPlanConvertor'
import { emptyDocument, applyOperations } from '../document'
import { stageDesignPreview } from '../stage-preview'
import { completeDesign } from '../design-completion'
import type { Operation } from '../schemas'
import { isRug } from '@/components/workspace/lib/gaming-catalog'
import { materialCatalog } from '../catalog'

function house(full = true, auto_decor = true) {
  const document = emptyDocument()
  const floor_id = document.projectFloorPlan.activeFloorId
  const operations: Operation[] = []
  for (let i = 0; i < 9; i++) {
    const x = i * 5
    operations.push({ op: 'add_room', floor_id, ref: 'room' + i, label: i < 6 ? 'Bedroom' : ['Living', 'Kitchen', 'Bathroom'][i - 6],
      x, z: 0, width: 5, depth: 5 })
    if (i < 7) operations.push({ op: 'place_furniture', floor_id, ref: 'anchor' + i,
      asset_id: i < 6 ? 'bed_single' : 'sofa', x: x + 2.5, z: 1.65, rotation: 180 })
    if (i < 6) operations.push({ op: 'add_opening', ref: 'door' + i, floor_id, room_id: 'room' + i, wall: 'south', position: 2.5,
      width: 1, height: 2.1, sill_height: 0, type: 'door' })
  }
  const designBrief = { brief: 'Coastal home', style: 'Coastal', variation_seed: 'shore', auto_decor }
  const build = () => stageDesignPreview({ name: 'House', document }, operations, full, { designBrief }).preview.document
  return { build, designBrief, floor_id }
}

test('six matching bedrooms get distinct textiles, real maps and clear art placements that survive save', () => {
  const { build, designBrief } = house()
  const document = build()
  expect(build()).toEqual(document)
  const snapshot = structuredClone(document)
  completeDesign(document, designBrief, true)
  expect(document).toEqual(snapshot)
  const { fp, sceneConfig } = sceneJSONToFloorPlanState(projectFloorPlanToSceneJSON(document.projectFloorPlan, document.sceneConfig))
  expect(new Set(sceneConfig.rooms.slice(0, 6).map(r => r.floorMaterial)).size).toBe(3)
  expect(sceneConfig.rooms[7].floorMaterial).toMatch(/tiles|concrete/)
  expect(sceneConfig.rooms[8].floorMaterial).toMatch(/^tiles/)
  const beds = fp.furniture.filter(f => f.type === 'bed_single')
  expect(new Set(beds.map(b => b.partMaterials?.upholstery?.tint)).size).toBe(6)
  for (const room of sceneConfig.rooms.slice(0, 7)) expect(room.wallOverrides?.north?.material).toBeTruthy()
  expect(fp.furniture.filter(f => isRug(f.type))).toHaveLength(7)
  expect(fp.wallDecor).toHaveLength(7)
  expect(fp.wallDecor.some(d => fp.openings.some(o => o.roomId === d.roomId && o.wall === d.wall))).toBe(false)
  const ids = [...sceneConfig.rooms.map(r => r.floorMaterial), ...sceneConfig.rooms.slice(0, 7).map(r => r.wallOverrides?.north?.material),
    ...beds.flatMap(b => [b.partMaterials?.upholstery?.materialId, b.partMaterials?.wood?.materialId])]
  for (const id of new Set(ids)) {
    const mat = MATERIAL_REGISTRY[id!]
    expect(mat.textureUrl).toBeTruthy()
    for (const url of [mat.textureUrl, mat.normalMapUrl, mat.roughnessMapUrl].filter(Boolean))
      expect(existsSync('public' + url) ? url : 'missing').toBe(url)
  }
})

test('basic materials and decor opt-out are respected', () => {
  const doc = house(false, false).build()
  const fp = doc.projectFloorPlan.floors[0].state
  const allowed = materialCatalog(false, true).map(m => m.id)
  for (const r of doc.sceneConfig.rooms) {
    for (const id of [r.floorMaterial, r.wallMaterial, r.wallOverrides?.north?.material].filter(Boolean)) expect(allowed).toContain(id)
  }
  expect(fp.wallDecor).toHaveLength(0)
  expect(fp.furniture).toHaveLength(7)
  expect(fp.furniture[0].partMaterials).toEqual({ wood: { materialId: 'wood' } })
})

test('later explicit finishes supersede generated slot maps', () => {
  const { build, floor_id } = house()
  const document = build()
  const id = document.projectFloorPlan.floors[0].state.furniture[0].id
  const edit = applyOperations(document, [{ op: 'move_furniture', floor_id, id, material_id: 'fabric' }], true)
  const bed = edit.document.projectFloorPlan.floors[0].state.furniture[0]
  expect(bed.partMaterials).toBeUndefined()
  expect(bed.materialId).toBe('fabric')
})

