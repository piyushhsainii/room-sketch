import { stairOptions } from './stair-schema';
import { z } from 'zod';
import { roofConfigSchema } from '@/components/workspace/lib/roof-schema';
import { OUTDOOR_OBJECT_TYPES } from '@/components/workspace/lib/outdoor-constants';
import { DOOR_VARIANTS, GLAZING_OPTIONS, WINDOW_VARIANTS } from '@/components/workspace/lib/opening-options';
import { LIGHT_FIXTURE_DEFAULTS, type LightFixtureType } from '@/components/workspace/lights-constant';
import { CUSTOM_ASSETS, MAX_MODEL_PARTS, type CustomAssetId } from '@/components/workspace/lib/custom-furniture';
import { RUG_FINISHES, type RugFinish } from '@/components/workspace/lib/gaming-catalog';
import { LIGHT_MODES, ROOM_MOODS, roomRgbEnabled } from '@/components/workspace/lib/rgb-lighting';

const id = z.string().min(1).max(100);
const coordinate = z.number().finite().min(-1000).max(1000);
const length = z.number().finite().min(0.05).max(100);
const label = z.string().trim().min(1).max(120);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/).describe('A six-digit hex color, including #.');
const wall = z.enum(['north', 'south', 'east', 'west']);
const rotation = z.number().finite().min(-360).max(360);
const furnitureDirection = {
  rotation: rotation.optional().describe('Clockwise degrees. Use only one direction field.'),
  headboard_wall: wall.optional().describe('Beds only. Turn pillows toward this wall without moving the centre.'),
  face_toward: z.object({ x: coordinate, z: coordinate }).strict().optional()
    .describe('Aim a sofa or directional chair at a floor point such as the dining table centre.'),
};
const entityHash = z.string().regex(/^[a-f0-9]{64}$/).optional().describe('Hash of the current saved entity from get_project.');
const elevation = z.number().finite().min(0).max(20);
const openingOptions = { variant: z.enum([...DOOR_VARIANTS, ...WINDOW_VARIANTS, 'opening-passage', 'opening-archway']).optional(),
  swing_direction: z.enum(['inward', 'outward']).optional().describe('Swing, pivot and folding doors only. Defaults to inward.'),
  flipped: z.boolean().optional().describe('Single swing or pivot door. Hinge at the higher wall offset when true.'),
  glazing: z.enum(GLAZING_OPTIONS).optional(), material_id: id.optional(),
  arch_rise: z.number().min(.1).max(5).optional().describe('Arched passage rise in metres. Height is measured to the crown.') };
export const furniturePaletteSchema = z.object({ wood: color, upholstery: color, metal: color }).strict();
const partCoordinate = z.number().finite().min(-20).max(20);
const partSize = z.number().finite().min(.01).max(20);
export const modelPartsSchema = z.array(z.object({
  shape: z.enum(['box', 'cylinder']),
  position: z.tuple([partCoordinate, partCoordinate, partCoordinate]).describe('Local centre [X, Y, Z] in metres. Y is up.'),
  size: z.tuple([partSize, partSize, partSize]).describe('Local [width, height, depth] in metres.'),
  finish: z.enum(['wood', 'upholstery', 'metal']).optional(), color: color.optional(),
  opacity: z.number().finite().min(.05).max(1).optional(),
}).strict()).min(1).max(MAX_MODEL_PARTS);
export const outdoorAnchorSchema = z.union([
  z.object({ kind: z.enum(['object', 'terrace', 'opening']), targetId: id, offsetX: coordinate.optional(), offsetZ: coordinate.optional() }).strict(),
  z.object({ kind: z.literal('facade'), targetId: id, side: wall, position: coordinate }).strict(),
]);
export const indoorAnchorSchema = z.union([
  z.object({ kind: z.enum(['surface', 'underside']), targetId: id, offsetX: coordinate.optional(), offsetZ: coordinate.optional(), offsetY: coordinate.optional() }).strict(),
  z.object({ kind: z.literal('room_edge'), targetId: id, side: wall, position: coordinate,
    level: z.enum(['wall', 'baseboard', 'cove']), offsetY: coordinate.optional() }).strict(),
]);
const modelFields = { model_parts: modelPartsSchema.optional().describe('Shape assembly for custom_model only.'), model_label: label.optional(),
  workstation: z.boolean().optional().describe('Desk only: show or hide the monitor, keyboard and mouse on the desktop.') };
const rugFields = { rug_finish: z.enum(Object.keys(RUG_FINISHES) as RugFinish[]).optional() };
const furnitureMaterialFields = {
  material_id: id.nullable().optional().describe('Furniture-domain catalog finish for built-in model furniture. Null restores its authored material. Use rug_finish for rugs.'),
  material_tint: color.nullable().optional().describe('Replace the finish base color while keeping its normal and roughness texture maps, for example grey leather. Requires a material_id on the object. Null restores the material color.'),
};
export const furnitureModelSchema = z.object({ asset_id: z.enum(Object.keys(CUSTOM_ASSETS) as CustomAssetId[]),
  width: length.optional(), depth: length.optional(), height: length.optional(), finish_palette: furniturePaletteSchema.optional(),
  model_parts: modelFields.model_parts }).strict();
export const projectIdSchema = z.string().uuid();
export const requestIdSchema = z.string().uuid().describe('A unique UUID for this write. Reuse it only when retrying the identical request.');
export const revisionSchema = z.string().uuid().nullable().describe('Latest revision from get_project, or null for a legacy unversioned document.');
const roomFields = { x: coordinate, z: coordinate, width: length, depth: length };
const wallThickness = z.number().min(.05).max(2).describe('Physical wall thickness in metres.');
const wallHeight = z.number().min(.3).max(12).describe('Wall height above this floor in metres.');
const point = z.object({ x: coordinate, z: coordinate }).strict();
const openingTypes = z.enum(['door', 'window', 'opening']);
const operations = [
  z.object({ op: z.literal('set_roof'), floor_id: id,
    roof: roofConfigSchema.describe('Complete project roof configuration. Section floorId accepts an earlier floor reference. Explicit sections replace automatic coverage. Pitch is in degrees.') }).strict(),
  z.object({ op: z.literal('remove_polygon_room'), floor_id: id, id, expected_hash: entityHash }).strict(),
  z.object({ op: z.literal('add_polygon_room'), floor_id: id, ref: id, label,
    vertices: z.array(z.object({ x: coordinate, z: coordinate }).strict()).min(3).max(100),
    edge_refs: z.array(id).min(3).max(100).optional().describe('One reference per edge in vertex order. Use with edge_index 0 when placing openings.'),
    wall_thickness: wallThickness.default(.15) }).strict(),
  z.object({ op: z.literal('add_wall'), floor_id: id, ref: id, start: point, end: point,
    wall_thickness: wallThickness.default(.15), height: wallHeight.optional(), material_id: id.optional() }).strict(),
  z.object({ op: z.literal('update_wall'), floor_id: id, id, expected_hash: entityHash,
    wall_thickness: wallThickness.optional(), height: wallHeight.optional(), material_id: id.optional() }).strict(),
  z.object({ op: z.literal('move_wall_node'), floor_id: id, id, x: coordinate, z: coordinate,
    affected_room_ids: z.array(id).max(100) }).strict(),
  z.object({ op: z.literal('add_wall_opening'), floor_id: id, wall_id: id, edge_index: z.number().int().min(0).max(100).default(0),
    ref: id, type: openingTypes, ...openingOptions, position: coordinate.describe('Centre distance from the first vertex, in metres.'),
    width: length, height: length, sill_height: elevation.default(0) }).strict(),
  z.object({ op: z.literal('add_room'), floor_id: id, ref: id, label, ...roomFields, wall_thickness: wallThickness.optional(),
    wall_type: z.enum(['solid', 'open', 'railing']).optional().describe('Use open for a labeled activity zone without enclosing partitions.') }).strict(),
  z.object({ op: z.literal('add_stair'), floor_id: id, destination_floor_id: id, ref: id,
    x: coordinate.describe('X of the unrotated footprint corner.'), z: coordinate.describe('Z of the unrotated footprint corner.'),
    width: length.min(.8).max(4), depth: length.max(16),
    rotation: rotation.default(0)
      .describe('Heading uphill in degrees, measured from +Z toward +X around the centre.'),
    ...stairOptions, material_id: id.optional().describe('Tread finish from list_materials with domain stairs.') }).strict(),
  z.object({ op: z.literal('update_stair'), floor_id: id, id, expected_hash: entityHash,
    ...stairOptions, x: coordinate.optional(), z: coordinate.optional(), width: length.min(.8).max(4).optional(), depth: length.max(16).optional(),
    rotation: rotation.optional(), destination_floor_id: id.optional(),
    material_id: id.nullable().optional().describe('Tread finish from the stairs material catalog, or null for the default finish.') }).strict(),
  z.object({ op: z.literal('update_room'), floor_id: id, id, expected_hash: entityHash,
    label: label.optional(), x: coordinate.optional(), z: coordinate.optional(),
    width: length.optional(), depth: length.optional(), wall_thickness: wallThickness.optional(),
    wall_type: z.enum(['solid', 'open', 'railing']).optional(), carry_contents: z.boolean().optional() }).strict(),
  z.object({ op: z.literal('add_opening'), floor_id: id, ref: id, room_id: id,
    type: openingTypes, wall, ...openingOptions,
    position: coordinate.describe('Centre offset in metres along wall from its room origin.'), width: length,
    height: length, sill_height: elevation.default(0) }).strict(),
  z.object({ op: z.literal('update_opening'), floor_id: id, id, expected_hash: entityHash, ...openingOptions,
    is_open: z.boolean().optional(), open_amount: z.number().finite().min(0).max(1).optional(),
    width: length.optional(), height: length.optional(), sill_height: elevation.optional(), position: coordinate.optional() }).strict(),
  z.object({ op: z.literal('place_furniture'), floor_id: id, ref: id, asset_id: id,
    x: coordinate, z: coordinate, ...furnitureDirection, height_offset: elevation.optional(),
    window_id: id.optional().describe('Curtains only. Same-floor window ID or earlier batch ref. x and z choose the side for a segment window. The mount determines rotation, dimensions and height offset.'),
    width: length.optional(), depth: length.optional(), height: length.optional(), finish_palette: furniturePaletteSchema.optional(), ...modelFields, ...rugFields, ...furnitureMaterialFields }).strict()
    .refine(input => input.face_toward === undefined || input.rotation === undefined, 'Choose face_toward or rotation, not both.'),
  z.object({ op: z.literal('move_furniture'), floor_id: id, id, x: coordinate.optional(), z: coordinate.optional(),
    delta_x: coordinate.optional(), delta_z: coordinate.optional(),
    expected_position: z.object({ x: coordinate, z: coordinate }).strict().optional(),
    if_unmoved: z.boolean().optional().describe('Require expected_position to match before editing.'),
    expected_hash: entityHash,
    ...furnitureDirection, height_offset: elevation.optional(), width: length.optional(), depth: length.optional(),
    height: length.optional(), finish_palette: furniturePaletteSchema.optional(), ...modelFields, ...rugFields, ...furnitureMaterialFields }).strict().refine(
    input => (input.x === undefined && input.z === undefined || input.delta_x === undefined && input.delta_z === undefined) &&
      (!input.if_unmoved || input.expected_position !== undefined) && (input.face_toward === undefined || input.rotation === undefined),
    'Use absolute or relative coordinates. if_unmoved requires expected_position. Choose face_toward or rotation, not both.'),
  z.object({ op: z.literal('set_room_material'), floor_id: id, room_id: id,
    domain: z.enum(['floor', 'wall', 'exterior']), wall: wall.optional(), material_id: id }).strict().refine(
      value => value.wall === undefined || value.domain === 'wall', { path: ['wall'], message: 'A side is supported only with domain wall. Omit wall for exterior or floor finishes.' }),
  z.object({ op: z.literal('place_outdoor'), floor_id: id, ref: id, type: z.enum(OUTDOOR_OBJECT_TYPES),
    x: coordinate, z: coordinate, rotation: rotation.default(0), width: length.optional(), depth: length.optional(), color: color.optional(),
    tilt: z.number().min(-30).max(30).optional().describe('Umbrella canopy tilt in degrees.'),
    anchor: outdoorAnchorSchema.optional().describe('Use a same-floor entity ID or an earlier batch ref as targetId.') }).strict(),
  z.object({ op: z.literal('repair_outdoor_surface'), floor_id: id, id }).strict(),
  z.object({ op: z.literal('add_light'), floor_id: id, ref: id,
    type: z.enum(Object.keys(LIGHT_FIXTURE_DEFAULTS) as LightFixtureType[]).exclude(['string_lights']),
    anchor: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('point'), x: coordinate, z: coordinate }).strict(),
      z.object({ kind: z.literal('room_wall'), room_id: id, wall, position: coordinate }).strict(),
    ]).optional().describe('Required unless indoor_anchor is supplied.'), color: color.optional(), intensity: z.number().finite().min(0).max(10).optional(),
    height: elevation.optional(), width: length.optional(), cast_shadow: z.boolean().optional(),
    enabled: z.boolean().optional().describe('Fixture power. False switches off illumination and glow while retaining intensity.'),
    mode: z.enum(LIGHT_MODES).optional(), indoor_anchor: indoorAnchorSchema.optional() }).strict(),
  z.object({ op: z.literal('set_lighting_mood'), floor_id: id, room_id: id, mood: z.enum(ROOM_MOODS) }).strict(),
  z.object({ op: z.literal('update_light'), floor_id: id, id, expected_hash: entityHash,
    color: color.optional(), intensity: z.number().finite().min(0).max(10).optional(),
    enabled: z.boolean().optional().describe('Saved fixture power, independent of brightness. Use enabled=false to switch off without losing intensity.'),
    mode: z.enum(LIGHT_MODES).optional() }).strict(),
  z.object({ op: z.literal('set_scene_lighting'), floor_id: id,
    ambient_intensity: z.number().finite().min(0).max(2).optional(), sun_enabled: z.boolean().optional(),
    lights_enabled: z.boolean().optional().describe('Scene-wide fixture master switch; preserves individual fixture power and brightness. Does not switch off sunlight.'),
    sun_hour: z.number().finite().min(0).max(24).optional() }).strict(),
  z.object({ op: z.literal('add_brand_sign'), floor_id: id, ref: id, room_id: id, wall, position: coordinate,
    width: length.max(4), height: elevation, text: z.string().trim().min(1).max(40), subtitle: z.string().max(80).optional(),
    background_color: color.optional(), text_color: color.optional(), facing_inward: z.boolean().default(true) }).strict(),
  z.object({ op: z.literal('add_wall_art'), floor_id: id, ref: id, room_id: id, wall, position: coordinate,
    width: length.min(.25).max(3).default(.9), height: elevation.default(1.5) }).strict(),
  z.object({ op: z.literal('set_brand_theme'), floor_id: id, room_id: id,
    primary: color, secondary: color, accent: color }).strict(),
  z.object({ op: z.literal('remove_entity'), floor_id: id, id, expected_hash: entityHash,
    kind: z.enum(['room', 'opening', 'furniture', 'light', 'outdoor', 'wall_decor', 'stair']) }).strict(),
  z.object({ op: z.literal('add_floor'), ref: id, label,
    height: z.number().finite().min(2).max(10).default(2.7) }).strict(),
] as const;
export const operationSchema = z.discriminatedUnion('op', operations);
export const operationNames = operations.map(schema => schema.shape.op.value).filter(name => name !== 'set_lighting_mood' || roomRgbEnabled());
export function describeOperationShape(name: string) {
  const operation = operations.find(schema => schema.shape.op.value === name);
  if (!operation || !operationNames.some(enabled => enabled === name)) return null;
  const { properties, required } = z.toJSONSchema(operation, { io: 'input' });
  return { op: name, required: required?.filter(key => key !== 'op') ?? [],
    fields: Object.fromEntries(Object.entries(properties ?? {}).filter(([key]) => key !== 'op')) };
}
export const operationsSchema = z.array(operationSchema).min(1).max(100);
export const autoRepairSchema = z.boolean().optional().describe('Trim supported outdoor surfaces around enclosed rooms in the draft. Use the same setting on preview and apply.');
export type Operation = z.infer<typeof operationSchema>;

export const tokenInputSchema = z.object({
  name: label,
  scopes: z.array(z.enum(['projects:read', 'projects:write'])).min(1).max(2),
  project_ids: z.array(projectIdSchema).min(1).max(50).nullable().default(null),
  expires_in_days: z.number().int().min(1).max(90).default(30),
}).strict().refine(input => !input.scopes.includes('projects:write') || input.scopes.includes('projects:read'), {
  message: 'Write access also requires read access.',
});
