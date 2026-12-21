import { z } from 'zod';
import rawArchetypes from './archetypes/v1.json';
import { BUILDING_TYPES } from '@/components/workspace/lib/design-profile';
import { roomRgbEnabled } from '@/components/workspace/lib/rgb-lighting';
import { furnitureCatalog, materialCatalog } from './catalog';
import { designBriefSchema } from './design-completion';
import type { DesignDocument } from './document';
import { McpToolError } from './errors';
import type { Operation } from './schemas';

const fraction = z.number().min(0).max(1);
const color = z.string().regex(/^#[a-f\d]{6}$/i);
const position = z.object({ asset_id: z.string(), x: fraction, z: fraction, rotation: z.number().min(0).max(360).optional(), face_asset: z.string().optional(), height_offset: z.number().min(0).max(5).optional(),
  rug_finish: z.enum(['rug-leather', 'rug-fabric', 'rug-carpet']).optional() }).strict();
export const archetypeSchema = z.object({
  id: z.string().regex(/^[a-z-]+$/), label: z.string().min(1).max(120), version: z.literal(1),
  building_type: z.enum(BUILDING_TYPES), min_width: z.number().min(2).max(20), min_depth: z.number().min(2).max(20),
  palette: z.object({ dominant: color, secondary: color, accent: color, proportions: z.tuple([z.literal(60), z.literal(30), z.literal(10)]) }),
  finishes: z.object({ floor: z.string(), wall: z.string() }), outdoor: z.boolean(),
  clearances: z.object({ walkway_m: z.number().min(0.8), chair_pullback_m: z.number().min(0.9) }),
  zones: z.array(z.object({ name: z.string(), purpose: z.string(), required: z.array(position).min(1), optional: z.array(position) })).min(1),
  lighting: z.array(z.object({ layer: z.enum(['ambient', 'task', 'accent', 'decorative']), kelvin: z.number().int().min(2000).max(6500) })).length(4),
  requirements: z.array(z.string()).max(20), self_check: z.array(z.string()).min(1),
}).strict();

export const archetypesEnabled = () => (process.env.MCP_ARCHETYPES ?? String(process.env.NODE_ENV !== 'production')) === 'true';
export const archetypes = z.array(archetypeSchema).parse(rawArchetypes);
export type Archetype = z.infer<typeof archetypeSchema>;
type Bounds = { x: number; z: number; width: number; depth: number };
type Target = { floorId: string; roomId: string; bounds: Bounds };

export function getArchetype(id: string) {
  const result = archetypes.find(entry => entry.id === id);
  if (!result) throw new McpToolError('not_found', 'Archetype unavailable. Call list_archetypes for supported IDs.');
  return result;
}

export function roomTarget(document: DesignDocument, floorId: string, roomId: string): Target {
  const room = document.projectFloorPlan.floors.find(floor => floor.id === floorId)?.state.rooms.find(room => room.id === roomId);
  if (!room) throw new McpToolError('not_found', 'A saved rectangular room is required.');
  return { floorId, roomId, bounds: room };
}

export function archetypeBrief(archetype: Archetype) {
  const { dominant, secondary, accent } = archetype.palette;
  return designBriefSchema.parse({ brief: archetype.label, building_type: archetype.building_type,
    style: archetype.id === 'gaming-room' ? 'Dark contemporary gaming room' : 'Contemporary',
    mood: archetype.id === 'gaming-room' ? 'Focused with violet accent lighting' : 'Balanced',
    palette: { dominant, secondary, accent }, outdoor: archetype.outdoor });
}

export function styleOperations(archetype: Archetype, { floorId: floor_id, roomId: room_id }: Target, fullMaterials: boolean): Operation[] {
  const available = materialCatalog(fullMaterials);
  return (['floor', 'wall'] as const).map(domain => ({
    op: 'set_room_material', floor_id, room_id, domain,
    material_id: available.some(item => item.id === archetype.finishes[domain] && item.domains.includes(domain))
      ? archetype.finishes[domain] : domain === 'floor' ? 'wood' : archetype.id === 'gaming-room' ? 'concrete' : 'paint',
  }));
}

export function furnishingOperations(archetype: Archetype, { floorId: floor_id, roomId, bounds }: Target): Operation[] {
  if (bounds.width < archetype.min_width || bounds.depth < archetype.min_depth)
    throw new McpToolError('room_too_small', `This layout needs at least ${archetype.min_width} × ${archetype.min_depth} m.`,
      { min_width: archetype.min_width, min_depth: archetype.min_depth });
  const assets = new Map(furnitureCatalog().map(asset => [asset.id, asset]));
  const operations: Operation[] = [];
  archetype.zones.forEach((zone, zoneIndex) => {
    const slots = zone.required.map(item => {
      const asset = assets.get(item.asset_id);
      if (!asset) throw new McpToolError('unsupported_asset', `Catalog asset unavailable: ${item.asset_id}.`);
      if (asset.width > bounds.width || asset.depth > bounds.depth) {
        throw new McpToolError('room_too_small', `${asset.label} does not fit within this room at its catalog size.`,
          { asset_id: asset.id, min_width: asset.width, min_depth: asset.depth });
      }
      return { item, asset, x: bounds.x + Math.max(asset.width / 2, Math.min(bounds.width - asset.width / 2, item.x * bounds.width)),
        z: bounds.z + Math.max(asset.depth / 2, Math.min(bounds.depth - asset.depth / 2, item.z * bounds.depth)) };
    });
    slots.forEach(({ item, asset, x, z }, itemIndex) => {
      const target = item.face_asset ? slots.find(slot => slot.asset.id === item.face_asset) : undefined;
      if (item.face_asset && (!target || target.x === x && target.z === z))
        throw new McpToolError('invalid_geometry', `${asset.label} has no separate focal asset in this zone.`);
      operations.push({ op: 'place_furniture', floor_id, ref: `archetype-${zoneIndex}-${itemIndex}`, asset_id: asset.id, x, z,
        ...(item.rotation !== undefined ? { rotation: item.rotation } :
            target ? { face_toward: { x: target.x, z: target.z } } : { rotation: 0 }),
        height_offset: item.height_offset, rug_finish: item.rug_finish });
    });
    const point = zone.required[0];
    operations.push({ op: 'add_light', floor_id, ref: `light-${zoneIndex}`, type: zoneIndex === 0 ? 'ceiling_recessed' : 'ceiling_pendant',
      anchor: { kind: 'point', x: bounds.x + point.x * bounds.width, z: bounds.z + Math.max(0.2, point.z) * bounds.depth },
      color: archetype.id === 'gaming-room' ? '#f2ecff' : '#fff1e0', intensity: 2.5 });
  });
  if (archetype.id === 'gaming-room') {
    operations.push({ op: 'add_light', floor_id, ref: 'gaming-accent', type: 'shelf_strip', width: 1.1, color: '#a98aff', intensity: 2,
      ...(roomRgbEnabled() ? { indoor_anchor: { kind: 'underside', targetId: 'archetype-0-0' }, mode: 'breathing' }
        : { anchor: { kind: 'room_wall', room_id: roomId, wall: 'north', position: bounds.width * 0.25 } }) });
  }
  return operations;
}

export function createRoomOperations(archetype: Archetype, floorId: string, bounds: Bounds, fullMaterials: boolean): Operation[] {
  const target = { floorId, roomId: 'archetype-room', bounds };
  return [
    { op: 'add_room', floor_id: floorId, ref: target.roomId, label: archetype.label, ...bounds },
    { op: 'add_opening', floor_id: floorId, room_id: target.roomId, ref: 'archetype-entry', type: 'door', wall: 'south',
      position: bounds.width * 0.25, width: 0.9, height: 2.1, sill_height: 0 },
    ...styleOperations(archetype, target, fullMaterials),
    ...furnishingOperations(archetype, target),
  ];
}

export function terraceOperations({ floorId: floor_id, bounds }: Target): Operation[] {
  const x = bounds.x + bounds.width / 2;
  const z = bounds.z + bounds.depth + 2.1;
  const place = (type: Extract<Operation, { op: 'place_outdoor' }>['type'], ref: string, dx: number,
    extra: Partial<Extract<Operation, { op: 'place_outdoor' }>> = {}): Operation =>
    ({ op: 'place_outdoor', floor_id, ref, type, x: x + dx, z, rotation: 0, ...extra });
  return [
    place('terrace', 'terrace', 0, { width: 6, depth: 3.6 }),
    place('patio_set', 'terrace-left', -1.65, { anchor: { kind: 'terrace', targetId: 'terrace', offsetX: -1.65 } }),
    place('patio_set', 'terrace-right', 1.65, { anchor: { kind: 'terrace', targetId: 'terrace', offsetX: 1.65 } }),
    place('patio_umbrella', 'terrace-shade', 1.65, { anchor: { kind: 'object', targetId: 'terrace-right' } }),
    place('planter', 'terrace-planter', 2.6, { z: z + 1.4 }),
    place('outdoor_string_lights', 'terrace-lighting', 0, { z: z + 1.3, width: 4.8 }),
  ];
}
