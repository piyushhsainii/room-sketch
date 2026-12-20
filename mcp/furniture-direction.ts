import sofas from '@/components/workspace/lib/sofas.json';
import { seatFront } from '@/components/workspace/lib/furniture-transform';
import type { FloorPlanState } from '@/components/workspace/lib/constants';
import { getFurnitureFootprintFor, type PlacedFurniture } from '@/components/workspace/lib/furniture-constants';
import studio from '@/components/workspace/lib/studio.json';
import { McpToolError } from './errors';
import type { Operation } from './schemas';

const beds = new Set(['bed_single', 'bed_double', 'bed_bunk', 'bed_platform', 'bed_canopy',
  ...Object.keys(studio).filter(id => id.startsWith('studio_bed_'))]);
const seats = new Set(['sofa', 'single_sofa', 'sofa_l', 'sofa_loveseat', 'lounge_recliner', 'chair', 'desk_chair',
  'studio_dining_banquette', ...Object.keys(sofas), ...Object.keys(studio).filter(id => id.startsWith('studio_chair_'))]);
export const diningChair = (id: string) => id === 'chair' || id.startsWith('studio_chair_');
export const diningTable = (id: string) => id === 'dining_table' ||
  studio[id as keyof typeof studio]?.group === 'dining-tables';

// The editor rotates clockwise in X/Z. Local +Z is the headboard or backrest.
const headboardDegrees = { north: 180, east: 270, south: 0, west: 90 };
export function directionMetadata(id: string) {
  if (seatFront(id) === 1) return { facing_at_zero: '+Z/south', backrest_at_zero: '-Z/north',
    facing_degrees: { north: 180, east: 270, south: 0, west: 90 } };
  if (beds.has(id)) return { facing_at_zero: '-Z/north', headboard_at_zero: '+Z/south',
    headboard_wall_degrees: headboardDegrees };
  if (seats.has(id)) return { facing_at_zero: '-Z/north', backrest_at_zero: '+Z/south',
    facing_degrees: { north: 0, east: 90, south: 180, west: 270 } };
}

type Edit = Extract<Operation, { op: 'place_furniture' | 'move_furniture' }>;
// Only flip an unrotated footprint. A quarter turn could introduce collisions.
function defaultRotation(item: PlacedFurniture, fp: FloorPlanState) {
  if (!beds.has(item.type) && (!seats.has(item.type) || diningChair(item.type) || item.type === 'desk_chair')) return 0;
  const { w, d } = getFurnitureFootprintFor(item);
  const rooms = fp.rooms.filter(room => item.x - w / 2 >= room.x && item.x + w / 2 <= room.x + room.width &&
    item.z - d / 2 >= room.z && item.z + d / 2 <= room.z + room.depth);
  if (rooms.length !== 1) return 0;
  const [room] = rooms;
  if (room.wallType && room.wallType !== 'solid') return 0;
  const nearWall = (room.wallThickness ?? .15) / 2 + .2;
  if (item.z - d / 2 - room.z > nearWall || room.z + room.depth - item.z - d / 2 <= nearWall) return 0;
  if (fp.openings.some(opening => opening.roomId === room.id && opening.wall === 'north' &&
    Math.abs(room.x + opening.position - item.x) < (opening.width + w) / 2)) return 0;
  return Math.PI;
}

export function furnitureRotation(edit: Edit, item: PlacedFurniture, fp: FloorPlanState) {
  const { type, x, z } = item;
  const { headboard_wall, face_toward, rotation } = edit;
  if ([headboard_wall, face_toward, rotation].filter(value => value !== undefined).length > 1)
    throw new McpToolError('invalid_geometry', 'Choose only one of rotation, headboard_wall or face_toward.');
  if (headboard_wall) {
    if (!beds.has(type)) throw new McpToolError('unsupported_asset', 'headboard_wall requires a bed.');
    return headboardDegrees[headboard_wall] * Math.PI / 180;
  }
  if (face_toward) {
    if (!seats.has(type) && seatFront(type) !== 1) throw new McpToolError('unsupported_asset', 'face_toward requires directional seating.');
    const dx = face_toward.x - x, dz = face_toward.z - z;
    if (Math.hypot(dx, dz) < 1e-6)
      throw new McpToolError('invalid_geometry', 'Choose a target away from the seat centre.');
    const front = seatFront(type);
    const angle = Math.atan2(-front * dx, front * dz);
    return angle < 0 ? angle + 2 * Math.PI : angle;
  }
  if (rotation !== undefined) return rotation * Math.PI / 180;
  return edit.op === 'place_furniture' ? defaultRotation(item, fp) : item.rotation;
}
