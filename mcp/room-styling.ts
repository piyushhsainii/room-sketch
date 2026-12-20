import type { EditorRoom, FloorPlanState, WallMaterial } from '@/components/workspace/lib/constants'
import type { DesignProfile } from '@/components/workspace/lib/design-profile'
import { getFurnitureFootprintFor, type PlacedFurniture } from '@/components/workspace/lib/furniture-constants'
import { isRug } from '@/components/workspace/lib/gaming-catalog'
import { isCustomAsset } from '@/components/workspace/lib/custom-furniture'
import type { RoomSceneConfig } from '@/components/workspace/lib/scene-config'
import { entityId } from './entity-ids'

type Palette = DesignProfile['palette']
const walls = ['south', 'west', 'north', 'east'] as const
const bed = /^(?:studio_)?bed(?:_|$)/
const sofa = /^(?:single_)?sofa(?:_|$)/

function mix(a: string, b: string, weight: number) {
  const channel = (color: string, i: number) => parseInt(color.slice(i, i + 2), 16)
  return '#' + [1, 3, 5].map(i => Math.round(channel(a, i) * (1 - weight) + channel(b, i) * weight)
    .toString(16).padStart(2, '0')).join('')
}

export function roomPalette(base: Palette, index: number) {
  const { dominant, secondary, accent } = base
  const accents = [accent, mix(secondary, accent, .18), mix(accent, '#182C37', .45),
    mix(accent, dominant, .32), mix(secondary, '#332431', .5), mix(accent, secondary, .5)]
  return { dominant, secondary, accent: accents[index % accents.length] }
}

export function finishPiece(piece: PlacedFurniture, palette: Palette, full: boolean, index: number) {
  if (piece.materialId || piece.materialTint || piece.finishPalette || piece.partMaterials || isRug(piece.type)) return
  const soft = bed.test(piece.type) || /sofa|chair|bench|stool|recliner/.test(piece.type)
  const timber = /desk|table|wardrobe|cabinet|bookcase|shelf|dresser|nightstand|console|sideboard/.test(piece.type)
  const upholstery = /armchair|single_sofa/.test(piece.type) ? mix(palette.dominant, palette.secondary, .23) : palette.accent
  piece.finishPalette = { wood: palette.secondary, upholstery, metal: '#343537' }
  if (isCustomAsset(piece.type) || (!soft && !timber)) return
  // Only semantic slots receive maps. Preserve glazing, hardware, sheets and cushions with authored names.
  piece.partMaterials = {
    wood: { materialId: 'wood', ...(timber && index % 2 && { tint: palette.secondary }) },
    ...(soft && full && { upholstery: { materialId: index % 2 ? 'fabric' : 'fabric-fine-weave', tint: upholstery } }),
  }
}

export function inside(room: EditorRoom, item: PlacedFurniture) {
  return item.x >= room.x && item.x < room.x + room.width && item.z >= room.z && item.z < room.z + room.depth
}

export function dressRoom(fp: FloorPlanState, room: EditorRoom, config: RoomSceneConfig, pieces: PlacedFurniture[],
  palette: Palette, index: number, full: boolean, allowAccent: boolean, decor: boolean, slots: number, changes: string[]) {
  if (room.cutout?.enabled || (room.wallType && room.wallType !== 'solid')) return
  const anchor = pieces.find(p => bed.test(p.type)) ?? pieces.find(p => sofa.test(p.type))
  if (!anchor && !/bedroom|living|lounge|study|office|dining|guest room/i.test(room.label)) return
  const turn = anchor ? Math.round(anchor.rotation / (Math.PI / 2)) : index
  const order = walls.map((_, i) => walls[((turn + i) % 4 + 4) % 4])
  const span = (wall: typeof walls[number]) => wall === 'north' || wall === 'south' ? room.width : room.depth
  const openings = fp.openings.filter(o => o.roomId === room.id)
  const feature = order.find(w => span(w) >= 1.8 && !openings.some(o => o.wall === w && o.width > span(w) * .45))
  if (feature && allowAccent && !config.wallOverrides && !config.brandTheme) {
    const material = full ? ['wood-slat-oak', 'fabric-panel-tan', 'wood-slat-dark'][index % 3] : 'wood'
    config.wallOverrides = { [feature]: { material: material as WallMaterial, color: mix(palette.dominant, palette.accent, .25) } }
  }
  if (!decor || slots <= 0) return
  if (fp.roomHeight >= 2.2 && !fp.wallDecor.some(d => d.roomId === room.id)) {
    for (const wall of order) {
      const width = Math.min(1.35, span(wall) * .36)
      const position = span(wall) / 2
      if (width < .65 || openings.some(o => o.wall === wall && Math.abs(o.position - position) < (width + o.width) / 2 + .15) ||
          fp.lights.some(l => (l.roomId === room.id && l.wall === wall) ||
            (l.indoorAnchor?.kind === 'room_edge' && l.indoorAnchor.targetId === room.id && l.indoorAnchor.side === wall)) ||
          pieces.some(p => {
            const { w, d } = getFurnitureFootprintFor(p)
            const x = p.x - room.x, z = p.z - room.z
            const distance = { north: z, south: room.depth - z, west: x, east: room.width - x }[wall]
            const along = wall === 'north' || wall === 'south' ? x : z
            const radius = Math.hypot(w, d) / 2
            return distance < radius + .12 && Math.abs(along - position) < width / 2 + radius
          })) continue
      fp.wallDecor.push({ id: entityId(), type: 'painting', roomId: room.id, wall, width, position,
        heightOffset: 1.55, scale: 1, facingInward: true })
      changes.push('Added framed art in ' + room.label + '.')
      slots--
      break
    }
  }
  if (!anchor || slots <= 0 || pieces.some(p => isRug(p.type)) || Math.abs(anchor.rotation - turn * Math.PI / 2) > .01) return
  const { w, d } = getFurnitureFootprintFor(anchor)
  const sleeping = bed.test(anchor.type)
  const offset = sleeping ? d * .32 : d * .5 + .44
  const x = anchor.x + Math.sin(anchor.rotation) * offset
  const z = anchor.z - Math.cos(anchor.rotation) * offset
  const margin = (room.wallThickness ?? .15) / 2 + .14
  const across = 2 * (Math.min(x - room.x, room.x + room.width - x) - margin)
  const along = 2 * (Math.min(z - room.z, room.z + room.depth - z) - margin)
  const width = Math.min(w + (sleeping ? 1 : .42), 3.2, turn % 2 ? along : across)
  const depth = Math.min(sleeping ? 1.55 : 1.85, turn % 2 ? across : along)
  if (width < 1.25 || depth < 1 || width < w * .8) return
  fp.furniture.push({ id: entityId(), type: 'gaming_rug_rect', x, z, rotation: anchor.rotation, scale: 1,
    targetWidth: width, targetDepth: depth, materialId: index % 2 ? 'rug-fabric' : 'rug-carpet',
    materialTint: mix(palette.accent, palette.dominant, index % 2 ? .34 : .6) })
  changes.push('Added a woven rug in ' + room.label + '.')
}
