import { designOptions, interiorScheme } from './design-options';
import { dressRoom, finishPiece, inside, roomPalette } from './room-styling'
import { entityId } from './entity-ids';
import { z } from 'zod'
import { BUILDING_TYPES, defaultDesignProfile } from '@/components/workspace/lib/design-profile'
import type { FloorMaterial, WallMaterial } from '@/components/workspace/lib/constants'
import type { Floor } from '@/components/workspace/lib/floor-data'
import type { RoomSceneConfig } from '@/components/workspace/lib/scene-config'
import { outdoorBounds, type PlacedOutdoorObject } from '@/components/workspace/lib/outdoor-constants'
import { facadePoint, rotateOutdoorOffset } from '@/components/workspace/lib/outdoor-anchors'
import { materialCatalog } from './catalog'
import type { DesignDocument, Diagnostic } from './document'
import type { Operation } from './schemas'

const hex = z.string().regex(/^#[\da-f]{6}$/i)

export const designBriefSchema = z.object({
  auto_decor: z.boolean().optional().describe('Set false for exact inventories, bare rooms or references that exclude additional rugs and wall art.'),
  variation_seed: z.string().trim().min(1).max(80).optional().describe('Reuse the seed from plan_workspace_design for this concept.'),
  brief: z.string().trim().min(1).max(4000),
  building_type: z.enum(BUILDING_TYPES).optional(),
  style: z.string().trim().min(1).max(120).optional(),
  mood: z.string().trim().min(1).max(120).optional(),
  palette: z.object({ dominant: hex, secondary: hex, accent: hex }).strict().optional(),
  outdoor: z.boolean().optional(),
}).strict()

export const requestTextSchema = z.string().trim().min(1).max(4000)
type DesignBrief = z.infer<typeof designBriefSchema>
type SkippedItem = { item: string; reason: string }

const sides = ['north', 'south', 'east', 'west'] as const
const wetRoom = /\b(wc|bath\w*|restroom|toilet|powder|wash\w*|shower)\b/i
const prepRoom = /\b(kitchen|prep|storage|utility|laundry|stock\w*|service|back.of.house)\b/i
const practicalRoom = /\b(garage|hall\w*|corridor|stairs?\w*|landing|workshop|office)\b/i
const socialRoom = /\b(lounge|living|dining|restaurant|cafe|café|reception)\b/i
const roomConfig = (configs: RoomSceneConfig[], id: string) => configs.find(config => config.roomId === id)
const availableSlots = ({ state }: Floor) => 2000 -
  [state.rooms, state.closedShapes, state.lineSegments, state.stairs, state.furniture, state.openings, state.lights, state.outdoorObjects, state.wallDecor].reduce((total, items) => total + items.length, 0)

export function validateFinishes(document: DesignDocument): Diagnostic[] {
  const diagnostics: Diagnostic[] = []
  for (const floor of document.projectFloorPlan.floors) {
    for (const room of floor.state.rooms) {
      const config = roomConfig(document.sceneConfig.rooms, room.id)
      const missing = [
        !config?.floorMaterial && 'floor',
        !(config?.wallMaterial || room.wallMaterial) && 'walls',
        !(config?.exteriorWallMaterial || room.exteriorWallMaterial) && 'facade',
        !config?.baseboardColor && 'baseboard',
        !config?.ceilingColor && 'ceiling',
      ].filter(Boolean)
      if (missing.length) diagnostics.push({ severity: 'warning', code: 'missing_finish', floor_id: floor.id,
        entity_id: room.id, message: `${room.label} has no explicit finish for ${missing.join(', ')}.` })
    }
    for (const segment of floor.state.lineSegments) {
      const config = roomConfig(document.sceneConfig.rooms, segment.id)
      if (!config?.wallMaterial || !config?.exteriorWallMaterial)
        diagnostics.push({ severity: 'warning', code: 'missing_finish', floor_id: floor.id,
          entity_id: segment.id, message: 'Line wall has no explicit finish for one or both faces.' })
    }
  }
  return diagnostics
}

function addFrontage(floor: Floor, changes: string[], skip: (item: string, reason: string) => void, accent: string, materialId: string) {
  const fp = floor.state
  if (fp.outdoorObjects.some(item => item.type === 'terrace' || item.type === 'patio_set')) {
    skip('outdoor seating', 'existing terrace or seating was preserved')
    return
  }
  const candidates = fp.rooms.flatMap(room => sides.map(side => ({
    room, side, span: side === 'north' || side === 'south' ? room.width : room.depth,
    doors: fp.openings.filter(item => item.roomId === room.id && item.type === 'door' && item.wall === side),
  }))).sort((a, b) => Number(b.doors.length > 0) - Number(a.doors.length > 0) || b.span - a.span)

  for (const { room, side, span, doors } of candidates) {
    if (wetRoom.test(room.label) || prepRoom.test(room.label)) continue
    const create = (type: PlacedOutdoorObject['type'], position: number, distance: number, props: Partial<PlacedOutdoorObject> = {}): PlacedOutdoorObject => {
      const face = facadePoint(room, side, position)
      return { id: entityId(), type, x: face.x + face.nx * distance, z: face.z + face.nz * distance,
        scale: 1, rotation: face.rotation, ...props }
    }
    const clear = (item: PlacedOutdoorObject, includeOutdoor = true) => {
      const bounds = outdoorBounds(item)
      const overlaps = (other: ReturnType<typeof outdoorBounds>) => bounds.minX < other.maxX - 0.001 &&
        bounds.maxX > other.minX + 0.001 && bounds.minZ < other.maxZ - 0.001 && bounds.maxZ > other.minZ + 0.001
      return !fp.rooms.some(r => overlaps({ minX: r.x, maxX: r.x + r.width, minZ: r.z, maxZ: r.z + r.depth })) &&
        !fp.lineNodes.some(node => node.x > bounds.minX && node.x < bounds.maxX && node.z > bounds.minZ && node.z < bounds.maxZ) &&
        (!includeOutdoor || !fp.outdoorObjects.some(other => overlaps(outdoorBounds(other))))
    }
    const walk = create('sidewalk', span / 2, 0.6, { width: span, depth: 1.2, color: '#B6ADA0' })
    if (!clear(walk, false)) continue
    const doorIntervals = doors.map(door => [door.position - door.width / 2 - 0.55, door.position + door.width / 2 + 0.55])
      .sort(([a], [b]) => a - b)
    const free: [number, number][] = []
    let start = 0.2
    for (const [left, right] of doorIntervals) {
      if (left > start) free.push([start, left])
      start = Math.max(start, right)
    }
    if (span - 0.2 > start) free.push([start, span - 0.2])
    for (const [left, right] of free.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))) {
      const width = Math.min(right - left, 10)
      if (width < 2.7) continue
      const center = (left + right) / 2
      const terrace = create('terrace', center, 2.7, { width, depth: 3, materialId, color: '#A78C6F' })
      if (!clear(terrace)) continue
      const added: PlacedOutdoorObject[] = [terrace]
      const count = Math.floor(width / 2.7)
      for (let i = 0; i < count; i++) {
        const table = create('patio_set', center - width / 2 + width * (i + 0.5) / count, 2.7)
        const offset = rotateOutdoorOffset(table.x - terrace.x, table.z - terrace.z, -terrace.rotation)
        table.anchor = { kind: 'terrace', targetId: terrace.id, offsetX: offset.x, offsetZ: offset.z }
        added.push(table, create('patio_umbrella', 0, 0, {
          x: table.x, z: table.z, color: accent, width: 2.35, depth: 2.35, anchor: { kind: 'object', targetId: table.id },
        }))
      }
      const addWalk = clear(walk)
      if (addWalk) added.unshift(walk)
      if (availableSlots(floor) < added.length) {
        skip('outdoor seating', 'the floor entity limit leaves no space for the terrace and seating set')
        return
      }
      if (!addWalk) skip('new sidewalk', 'the entry route overlaps an existing outdoor object')
      fp.outdoorObjects.push(...added)
      changes.push(`Added a ${width.toFixed(1)} m terrace at ${room.label} with ${count} shaded seating sets and a clear entry route.`)
      return
    }
  }
  skip('outdoor seating', 'the existing frontage has no clear seating bay')
}

function hasUnfinishedEntities(document: DesignDocument) {
  return validateFinishes(document).length > 0 || document.projectFloorPlan.floors.some(({ state }) =>
    state.openings.some(opening => (opening.type === 'door' && !opening.material) || (opening.type === 'window' && !opening.variant)) ||
    state.furniture.some(item => !item.finishPalette && !item.materialId && !item.partMaterials && !item.materialTint))
}

export function completeBatchDesign(document: DesignDocument, operations: Operation[], fullMaterials: boolean,
  context: { name: string; requestText?: string; brief?: DesignBrief; previous?: DesignDocument }) {
  const hasStructure = document.projectFloorPlan.floors.some(({ state }) => state.rooms.length || state.lineSegments.length)
  const build = hasStructure && operations.some(operation => operation.op === 'add_room' || operation.op === 'add_polygon_room' || operation.op === 'add_floor')
  if (!context.brief && !build && !hasUnfinishedEntities(document)) return
  const roomLabels = document.projectFloorPlan.floors.flatMap(({ state }) => state.rooms.map(room => room.label))
  const fallback = [context.name, ...roomLabels].join(' ').slice(0, 4000)
  return completeDesign(document, context.brief ?? { brief: context.requestText ?? fallback }, fullMaterials, {
    finishesOnly: !context.brief && !build,
    previous: context.previous,
    preserveRoof: operations.some(operation => operation.op === 'set_roof'),
  })
}

export function completeDesign(document: DesignDocument, input: DesignBrief, fullMaterials: boolean,
  { finishesOnly = false, preserveRoof = false, previous }: { finishesOnly?: boolean; preserveRoof?: boolean; previous?: DesignDocument } = {}) {
  const { projectFloorPlan: plan, sceneConfig: scene } = document
  const defaults = defaultDesignProfile(input.brief, input.building_type)
  const style = input.style ?? plan.styleProfile?.style ?? ''
  const scheme = interiorScheme(input.variation_seed ?? '', style || input.brief)
  const themed = input.variation_seed || scheme.theme.match.test(style || input.brief)
  const existing = new Set(previous?.projectFloorPlan.floors.flatMap(({ state }) => state.furniture.map(item => item.id)))
  const decor = input.auto_decor ?? !/\b(?:unfurnished|empty|bare|shell only|no (?:additional |extra )?(?:decor|décor|rugs?|artwork|art|furniture))\b/i.test(input.brief)
  const profile = { ...defaults, ...plan.styleProfile, buildingType: input.building_type ?? plan.styleProfile?.buildingType ?? defaults.buildingType,
    style: input.style ?? plan.styleProfile?.style ?? defaults.style, mood: input.mood ?? plan.styleProfile?.mood ?? defaults.mood,
    palette: input.palette ?? plan.styleProfile?.palette ?? (themed ? scheme.palette : defaults.palette),
    outdoor: input.outdoor ?? plan.styleProfile?.outdoor }
  if (!finishesOnly) plan.styleProfile = profile
  const changes = [`Design brief: ${profile.buildingType}, ${profile.style}, ${profile.mood}.`]
  const skipped: SkippedItem[] = []
  const skip = (item: string, reason: string) => {
    skipped.push({ item, reason })
    changes.push(`Skipped ${item}: ${reason}.`)
  }
  if (finishesOnly) skip('new roof, ground, seating and fixtures', 'the edit only required completion of existing finishes')
  const missing = validateFinishes(document)
  const materials = materialCatalog(fullMaterials)
  const choose = (domain: 'floor' | 'wall', ...choices: string[]) =>
    choices.find(id => materials.some(material => material.id === id && material.domains.includes(domain)))
  const historicMasonry = /\b(?:fortress|castle|medieval|historic masonry|ashlar)\b/i.test([input.brief, profile.style].join(' '))
  const marbleRequested = /\bmarble\b/i.test([input.brief, profile.style].join(' '))
  const marbleFloor = marbleRequested && choose('floor', 'marble')
  if (marbleRequested && !marbleFloor) skip('marble flooring', 'textured marble is unavailable in the current material catalog')
  const options = input.variation_seed ? designOptions(input.variation_seed, style || input.brief, fullMaterials).materials : undefined
  const facade = (!historicMasonry && options?.exterior[0] || choose('wall', ...(historicMasonry ? ['stone-weathered-masonry', 'paint'] : /timber|scandi/i.test(profile.style) ? ['wood-slat-oak', 'wood'] :
    /industrial|cafe|warm/i.test(profile.style) ? ['brick-red', 'wood'] : ['painted-bricks-001', 'paint']))) as WallMaterial
  const ground = choose('floor', 'concrete', 'solid-gray', 'plain') as FloorMaterial
  if (!finishesOnly && !scene.groundMaterial) {
    scene.groundMaterial = ground
    changes.push(`Filled ground material with ${ground}.`)
  }
  if (!finishesOnly && !preserveRoof && (!plan.roof || plan.roof.type === 'none')) {
    plan.roof = { type: 'flat', visible: true, color: '#54504B', material: 'paint', overhang: 0.12, parapet: 0.18 }
    changes.push('Added a flat roof with a parapet.')
  } else if (!finishesOnly && plan.roof.type !== 'flat') {
    skip('default flat roof', `the existing ${plan.roof.type} roof configuration was preserved`)
  }
  const sorted = [...plan.floors].sort((a, b) => a.elevation - b.elevation)
  const counts = new Map<string, number>()
  function surfaces(label: string) {
    const role = wetRoom.test(label) ? 'wet' : /\bgarage\b/i.test(label) ? 'garage' : prepRoom.test(label) ? 'prep' :
      /bed|guest|nursery|suite/i.test(label) ? 'sleep' : socialRoom.test(label) ? 'social' : 'other'
    const ordinal = counts.get(role) ?? 0
    counts.set(role, ordinal + 1)
    const index = ordinal + scheme.offset
    const dry = scheme.floors[(ordinal + (role === 'social' ? 1 : 0)) % scheme.floors.length]
    const floor = role === 'wet' ? choose('floor', options?.wet[ordinal % 2] ?? ['tiles-007-standard', 'tiles-095-standard'][ordinal % 2], 'tiles-038-wide', 'tile-ceramic') :
      role === 'garage' ? choose('floor', 'concrete-smooth', 'concrete') :
      role === 'prep' ? choose('floor', ...(options?.kitchen ?? []), 'concrete-smooth', 'concrete') :
      marbleFloor && /\b(?:great hall|entrance hall|foyer|gallery|lobby)\b/i.test(label) ? marbleFloor :
      choose('floor', !themed && role === 'social' ? 'wood-floor-herringbone' : dry, 'wood', 'plain')
    const wall = role === 'wet' ? choose('wall', 'tiles-038-standard', 'tile-ceramic', 'paint') :
      role === 'prep' ? choose('wall', 'tiles-030-wide', 'tiles-038-wide', 'paint') : 'paint'
    return { floor: floor as FloorMaterial, wall: wall as WallMaterial, index, palette: roomPalette(profile.palette, index) }
  }
  for (const floor of sorted) {
    const fp = floor.state
    const styled = new Set<string>()
    for (const shape of fp.closedShapes) {
      if (shape.cutout?.enabled) continue
      const finish = surfaces(shape.label ?? '')
      const config = roomConfig(scene.rooms, shape.id)
      shape.floorMaterial ??= config?.floorMaterial ?? finish.floor
      shape.wallMaterial ??= config?.wallMaterial ?? finish.wall
      shape.exteriorWallMaterial ??= config?.exteriorWallMaterial ?? facade
    }
    for (const room of fp.rooms) {
      const wet = wetRoom.test(room.label), prep = prepRoom.test(room.label)
      const practical = practicalRoom.test(room.label)
      const social = socialRoom.test(room.label)
      let config = roomConfig(scene.rooms, room.id)
      if (!config) { config = { roomId: room.id }; scene.rooms.push(config) }
      const finish = surfaces(room.label)
      const allowAccent = !config.wallMaterial && !room.wallMaterial && !config.wallColor
      config.floorMaterial ??= finish.floor
      config.wallMaterial ??= room.wallMaterial ?? finish.wall
      config.wallColor ??= wet || prep ? '#F8F5ED' : profile.palette.dominant
      config.exteriorWallMaterial ??= room.exteriorWallMaterial ?? facade
      config.baseboardColor ??= prep || wet ? '#8E918B' : profile.palette.secondary
      config.ceilingColor ??= '#F6F0E5'
      const pieces = fp.furniture.filter(item => inside(room, item) && !styled.has(item.id))
      for (const item of pieces) {
        styled.add(item.id)
        if (!existing.has(item.id)) finishPiece(item, finish.palette, fullMaterials, finish.index)
      }
      const furnishing = pieces.some(item => !existing.has(item.id) && /^(studio_)?bed(_|$)|sofa|desk|dining_table/.test(item.type))
      if (!wet && (!prep || social) && furnishing) {
        dressRoom(fp, room, config, pieces, finish.palette, finish.index, fullMaterials, allowAccent,
          decor && (!finishesOnly || !!previous), availableSlots(floor), changes)
      }
      if (finishesOnly) continue
      const roomLights = fp.lights.filter(light => light.roomId === room.id || (light.x !== undefined && light.z !== undefined &&
        light.x >= room.x && light.x < room.x + room.width && light.z >= room.z && light.z < room.z + room.depth))
      const fixtureLimit = () => availableSlots(floor) <= 0 || fp.lights.length >= 80
      // A decorative strip or sconce does not replace general room illumination.
      const hasGeneralLight = roomLights.some(light =>
        ['ceiling_recessed', 'ceiling_pendant', 'track_lighting', 'chandelier'].includes(light.type))
      if (!hasGeneralLight && fixtureLimit()) {
        skip(`general light in ${room.label}`, 'the floor entity or fixture limit was reached')
      } else if (!hasGeneralLight) {
        const table = social && fp.furniture.find(item => item.type === 'dining_table' &&
          item.x > room.x + .4 && item.x < room.x + room.width - .4 &&
          item.z > room.z + .4 && item.z < room.z + room.depth - .4)
        const recessed = prep || wet || practical || !social || fp.roomHeight < 2.5 || Math.min(room.width, room.depth) < 2.2
        const columns = recessed ? Math.max(1, Math.min(2, Math.ceil(room.width / 4))) : 1
        const rows = recessed ? Math.max(1, Math.min(2, Math.ceil(room.depth / 4))) : 1
        let count = 0
        for (let index = 0; index < columns * rows && !fixtureLimit(); index++) {
          const x = room.x + (index % columns + .5) * room.width / columns
          const z = room.z + (Math.floor(index / columns) + .5) * room.depth / rows
          fp.lights.push({ id: entityId(), type: recessed ? 'ceiling_recessed' : 'ceiling_pendant',
            x: !recessed && table ? table.x : x, z: !recessed && table ? table.z : z,
            heightOffset: Math.max(.2, fp.roomHeight - (recessed ? .04 : .35)),
            color: prep || wet || practical ? '#FFF1E2' : '#FFD9AF',
            intensity: recessed ? columns * rows > 1 ? 1.65 : 2.45 : 2.2,
            castShadow: !recessed && !!table && !fp.lights.some(light => light.castShadow), scale: 1 })
          count++
        }
        changes.push(`Added ${count} ${recessed ? 'recessed' : 'pendant'} light(s) in ${room.label}.`)
      }
      if (social && room.width >= 3.2 && room.depth >= 2.6 && !wet &&
        !roomLights.some(light => ['wall_sconce', 'wall_tube', 'wall_globe', 'shelf_strip'].includes(light.type))) {
        if (fixtureLimit()) {
          skip(`accent light in ${room.label}`, 'the floor entity or fixture limit was reached')
          continue
        }
        const wall = sides.find(side => {
          const span = side === 'north' || side === 'south' ? room.width : room.depth
          return !fp.wallDecor.some(item => item.roomId === room.id && item.wall === side) &&
            !fp.openings.some(opening => opening.roomId === room.id && opening.wall === side &&
            Math.abs(opening.position - span / 2) < opening.width / 2 + .25)
        })
        if (!wall) {
          skip(`accent light in ${room.label}`, 'an opening occupies the mounting position')
          continue
        }
        const span = wall === 'north' || wall === 'south' ? room.width : room.depth
        fp.lights.push({ id: entityId(), type: 'wall_sconce', roomId: room.id, wall, position: span / 2,
          facingInward: true, heightOffset: Math.min(1.62, fp.roomHeight - 0.2), color: '#FFD3A1',
          intensity: 1.15, castShadow: false, scale: 1 })
        changes.push(`Added warm accent lighting in ${room.label}.`)
      }
    }
    for (const segment of fp.lineSegments) {
      let config = roomConfig(scene.rooms, segment.id)
      if (!config) { config = { roomId: segment.id }; scene.rooms.push(config) }
      config.wallMaterial ??= 'paint'
      config.exteriorWallMaterial ??= facade
    }
    for (const opening of fp.openings) {
      if (opening.type === 'door') opening.material ??= scene.doorStyle
      if (opening.type === 'window') opening.variant ??= 'window-fixed'
    }
    for (const furniture of fp.furniture) {
      if (!styled.has(furniture.id) && !existing.has(furniture.id)) finishPiece(furniture, profile.palette, fullMaterials, 0)
    }
  }
  const groundFloor = sorted[0]
  const outdoor = profile.outdoor ?? ['cafe', 'restaurant', 'retail'].includes(profile.buildingType)
  if (!finishesOnly && !outdoor) {
    skip('outdoor seating and entry sign', profile.outdoor === false ? 'the brief excluded outdoor features' : 'the building type has no default outdoor program')
  }
  if (!finishesOnly && groundFloor && outdoor) {
    addFrontage(groundFloor, changes, skip, profile.palette.accent, choose('floor', 'paving-stone-149', 'concrete', 'solid-gray', 'plain')!)
    const fp = groundFloor.state
    const entry = fp.openings.find(opening => {
      if (opening.type !== 'door' || opening.segmentNodeIds || opening.height > fp.roomHeight - 0.55) return false
      const room = fp.rooms.find(item => item.id === opening.roomId)
      if (!room) return false
      const span = opening.wall === 'north' || opening.wall === 'south' ? room.width : room.depth
      if (opening.position < 0.65 || opening.position > span - 0.65) return false
      const face = facadePoint(room, opening.wall, opening.position)
      return !fp.rooms.some(other => other.id !== room.id &&
        face.x + face.nx * 0.2 > other.x && face.x + face.nx * 0.2 < other.x + other.width &&
        face.z + face.nz * 0.2 > other.z && face.z + face.nz * 0.2 < other.z + other.depth)
    })
    if (fp.wallDecor.some(decor => decor.type === 'brand_sign')) skip('entry sign', 'an existing sign was preserved')
    else if (profile.buildingType === 'residential') skip('entry sign', 'a commercial entry sign is outside the residential program')
    else if (!entry) skip('entry sign', 'no exterior doorway has enough mounting clearance')
    else if (availableSlots(groundFloor) <= 0) skip('entry sign', 'the floor entity limit was reached')
    else {
      fp.wallDecor.push({ id: entityId(), type: 'brand_sign', roomId: entry.roomId, wall: entry.wall, position: entry.position,
        width: 1.2, heightOffset: entry.height + 0.26, scale: 1, text: profile.buildingType === 'cafe' ? 'COFFEE' : 'YOUR SIGN',
        facingInward: false, backgroundColor: profile.palette.accent, textColor: '#FFFFFF' })
      changes.push('Added a placeholder sign above the exterior entry.')
    }
  }
  changes.push(...missing.map(item => `Filled finishes: ${item.message}`))
  return { profile, changes, skipped, diagnostics: validateFinishes(document) }
}
