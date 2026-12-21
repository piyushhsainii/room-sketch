import { FURNITURE_MODELS } from '@/components/workspace/mesh/furniture-model-registry';
import { validateStair } from './stairs';
import { defaultOpeningVariant, editPolygon, validatePolygonGeometry } from './polygon-editing';
import { pointInPolygon, zones } from './scene-inspection';
import { entityId } from './entity-ids';
import type { DoorStyle, EditorOpening, EditorRoom, FloorPlanState, FloorMaterial, WallMaterial } from '@/components/workspace/lib/constants';
import type { ProjectFloorPlan } from '@/components/workspace/lib/floor-data';
import type { RoofConfig } from '@/components/workspace/lib/floor-data';
import type { SceneConfig } from '@/components/workspace/lib/scene-config';
import { customFurnitureSize, getFurnitureFootprintFor, type FurnitureType, type PlacedFurniture } from '@/components/workspace/lib/furniture-constants';
import { DEFAULT_FP } from '@/components/workspace/lib/constants';
import { applyBrandTheme, brandFurniturePalette, brandSignColors, DEFAULT_BRAND_THEME } from '@/components/workspace/lib/brand-theme';
import { FURNITURE_SIZE_MULTIPLIER, isCustomAsset } from '@/components/workspace/lib/custom-furniture';
import { isGamingAsset, isRug } from '@/components/workspace/lib/gaming-catalog';
import { DOOR_VARIANTS, WINDOW_VARIANTS } from '@/components/workspace/lib/opening-options';
import { positionedOutdoorObjects, resolveOutdoorAnchor } from '@/components/workspace/lib/outdoor-anchors';
import type { PlacedOutdoorObject } from '@/components/workspace/lib/outdoor-constants';
import { LIGHT_FIXTURE_DEFAULTS } from '@/components/workspace/lights-constant';
import { timberline } from '@/components/workspace/lib/timberline';
import { compactHome } from '@/components/workspace/lib/compact-homes';
import { curtainPlacement, isCurtain } from '@/components/workspace/lib/curtain-placement';
import { resolveIndoorAnchor } from '@/components/workspace/lib/indoor-anchors';
import { lightControlPosition } from '@/components/workspace/lib/light-controls';
import { isStripHost, roomMoodLights, roomRgbEnabled, setRoomMood } from '@/components/workspace/lib/rgb-lighting';
import { furnitureCatalog, lightCatalog, materialCatalog } from './catalog';
import { furnitureRotation } from './furniture-direction';
import { McpToolError } from './errors';
import { payloadHash } from './payload-hash';
import { operationsSchema, type Operation } from './schemas';
import { repairWorkspaceSurface } from './workspace-review';
import { stairCutoutFootprint, type PlacedStairs } from '@/components/workspace/lib/stairs-constants';

export type DesignDocument = { revision: string | null; projectFloorPlan: ProjectFloorPlan; sceneConfig: SceneConfig };
export type Diagnostic = { severity: 'error' | 'warning'; code: string; floor_id: string; entity_id: string; message: string };

function guardEntity(entity: { id: string }, expected?: string) {
  if (expected && expected !== payloadHash(entity)) {
    throw new McpToolError('entity_changed', 'The saved entity no longer matches the expected value.',
      { id: entity.id, current: entity, entity_hash: payloadHash(entity), retryable: true });
  }
}


export function emptyDocument(): DesignDocument {
  const floorId = entityId();
  return { revision: null, projectFloorPlan: { floors: [{ id: floorId, label: 'Ground Floor', order: 0,
    elevation: 0, visible: true, state: structuredClone(DEFAULT_FP) }], activeFloorId: floorId,
    viewMode: 'single', showUnderlay: true, roof: { type: 'none', visible: false } },
    sceneConfig: { ambientIntensity: 0.6, wallRoughness: 0.85, wallTextured: true, showFurniture: true,
      showLabels: true, fogEnabled: false, doorStyle: 'wood_oak', globalFloorMaterial: 'plain', rooms: [], lights: [] } };
}

function intersects(a: EditorRoom, b: EditorRoom) {
  return Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.001 &&
    Math.min(a.z + a.depth, b.z + b.depth) - Math.max(a.z, b.z) > 0.001;
}

function wallFits(room: EditorRoom, wall: EditorOpening['wall'], position: number, width: number) {
  const wallLength = wall === 'north' || wall === 'south' ? room.width : room.depth;
  return position - width / 2 >= -0.001 && position + width / 2 <= wallLength + 0.001;
}

function openingOptions(type: EditorOpening['type'], input: { variant?: string; glazing?: EditorOpening['glazing']; material_id?: string;
  arch_rise?: number; width?: number; height?: number; swing_direction?: EditorOpening['swingDirection']; flipped?: boolean },
  fullMaterials: boolean, existing?: EditorOpening) {
  const variants: readonly string[] = type === 'door' ? DOOR_VARIANTS : type === 'window' ? WINDOW_VARIANTS :
    type === 'opening' ? ['opening-passage', 'opening-archway'] : [];
  if (input.variant && !variants.includes(input.variant)) throw new McpToolError('unsupported_variant', 'Opening variant must match the opening type.');
  if (input.glazing && type !== 'window') throw new McpToolError('unsupported_variant', 'Glazing finish is a window setting.');
  const variant = input.variant ?? existing?.variant ?? defaultOpeningVariant(type);
  if (input.swing_direction !== undefined && (type !== 'door' || !/^door-(swing-|pivot|folding-)/.test(variant ?? '')))
    throw new McpToolError('unsupported_variant', 'Swing direction requires a swing, pivot or folding door.');
  if (input.flipped !== undefined && (type !== 'door' || !['door-swing-single', 'door-pivot'].includes(variant ?? '')))
    throw new McpToolError('unsupported_variant', 'Hinge reversal requires a single swing or pivot door.');
  if (input.material_id && (type !== 'door' || !materialCatalog(fullMaterials).some(entry => entry.id === input.material_id && entry.domains.includes('door'))))
    throw new McpToolError('unsupported_material', 'Material is unavailable for door openings on this account plan.');
  const arched = (input.variant ?? existing?.variant) === 'opening-archway';
  const height = input.height ?? existing?.height ?? 0;
  const width = input.width ?? existing?.width ?? 0;
  const archRise = arched ? input.arch_rise ?? existing?.archRise ??
    (input.variant === 'opening-archway' ? Math.min(width * .35, height * .4) : undefined) : undefined;
  if (input.arch_rise !== undefined && !arched || archRise !== undefined && (archRise < .1 || archRise >= height))
    throw new McpToolError('invalid_geometry', 'Arch rise requires opening-archway and must be below the opening height.');
  return { ...(input.variant && { variant: input.variant }), ...(input.glazing && { glazing: input.glazing }),
    ...(input.swing_direction && { swingDirection: input.swing_direction }),
    ...(input.flipped !== undefined && { flipped: input.flipped }),
    ...(input.material_id && { material: input.material_id as DoorStyle }), archRise };
}

function checkSurfaceFinish(id: string, domain: 'wall' | 'floor' | 'stairs' | 'furniture', fullMaterials: boolean) {
  if (!materialCatalog(fullMaterials, true).some(item => item.id === id && item.domains.includes(domain)))
    throw new McpToolError('unsupported_material', `Material ${id} is unavailable for ${domain} on this account plan.`,
      { field: 'material_id', next_steps: [`Call list_materials with domain "${domain}" or search_catalog for alternatives.`] });
}

function applyFurnitureMaterial(item: PlacedFurniture, operation: { material_id?: string | null; material_tint?: string | null }, fullMaterials: boolean) {
  if ((operation.material_id !== undefined || operation.material_tint !== undefined) && isCustomAsset(item.type))
    throw new McpToolError('unsupported_material', 'Catalog surface finishes apply to built-in model furniture. Use rug_finish for rugs and finish_palette for custom presets.');
  if (operation.material_id !== undefined) {
    if (operation.material_id === null) {
      delete item.materialId;
      delete item.materialTint;
    } else {
      checkSurfaceFinish(operation.material_id, 'furniture', fullMaterials);
      item.materialId = operation.material_id;
      delete item.partMaterials;
    }
  }
  if (operation.material_tint === null) delete item.materialTint;
  else if (operation.material_tint !== undefined) {
    if (!item.materialId || isCustomAsset(item.type)) throw new McpToolError('unsupported_material', 'A material tint requires a selected furniture-domain material on built-in model furniture.');
    checkSurfaceFinish(item.materialId, 'furniture', fullMaterials);
    item.materialTint = operation.material_tint;
  }
}

export function validateDocument(document: DesignDocument): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  let warnings = 0;
  let omittedWarnings = 0;
  for (const floor of document.projectFloorPlan.floors) {
    const add = (severity: Diagnostic['severity'], code: string, entity_id: string, message: string) => {
      if (severity === 'warning' && warnings++ >= 100) { omittedWarnings++; return; }
      diagnostics.push({ severity, code, floor_id: floor.id, entity_id, message });
    };
    const fp = floor.state;
    const roomZones = zones(fp);
    for (const light of fp.lights ?? []) {
      if (!lightControlPosition(light, fp)) add('error', 'unresolved_light_control', light.id,
        'Light has no valid control position. Repair its room, wall, furniture or path anchor before saving.');
    }
    for (const room of fp.rooms) {
      if (![room.x, room.z, room.width, room.depth].every(Number.isFinite) || room.width <= 0 || room.depth <= 0)
        add('error', 'invalid_dimensions', room.id, 'Room coordinates must be finite and dimensions positive.');
    }
    for (let i = 0; i < fp.rooms.length; i++) for (let j = i + 1; j < fp.rooms.length; j++) {
      if (intersects(fp.rooms[i], fp.rooms[j])) add('warning', 'room_overlap', fp.rooms[i].id,
        `Overlaps room ${fp.rooms[j].id}. Review the layout; existing editor rooms may intentionally overlap.`);
    }
    for (const opening of fp.openings.filter(item => !item.segmentNodeIds)) {
      const room = fp.rooms.find(item => item.id === opening.roomId);
      if (!room) { add('error', 'missing_host', opening.id, 'Opening has no host room.'); continue; }
      if (![opening.position, opening.width, opening.height, opening.sillHeight].every(Number.isFinite) ||
        opening.width <= 0 || opening.height <= 0 || opening.sillHeight < 0 ||
        !wallFits(room, opening.wall, opening.position, opening.width) ||
        opening.height + opening.sillHeight > fp.roomHeight + 0.001)
        add('error', 'opening_outside_wall', opening.id, 'Opening must fit horizontally and vertically within its host wall.');
    }
    for (const furniture of fp.furniture) {
      if (!roomZones.some(room => pointInPolygon(furniture, room.polygon)))
        add('warning', 'furniture_outside_room', furniture.id, 'Furniture centre is outside all rooms; check the preview.');
    }
  }
  if (omittedWarnings) diagnostics.push({ severity: 'warning', code: 'diagnostics_truncated', floor_id: '', entity_id: '',
    message: `${omittedWarnings} additional placement warnings omitted. Inspect individual floors for details.` });
  return diagnostics;
}

/** All operations run on a clone. Invalid batches never mutate the caller's document. */
export function applyOperations(source: DesignDocument, input: Operation[], fullMaterials = false) {
  const operations = operationsSchema.parse(input);
  const document = structuredClone(source);
  const refs: Record<string, string> = Object.create(null);
  const changes: string[] = [];
  const resolve = (id: string) => Object.hasOwn(refs, id) ? refs[id] : id;
  const issueId = (ref: string, existingId?: string) => {
    if (Object.hasOwn(refs, ref)) throw new McpToolError('duplicate_reference', `Duplicate batch reference: ${ref}`);
    const id = existingId ?? entityId(); refs[ref] = id; return id;
  };
  let activeOperation: Operation | undefined;
  try { for (const operation of operations) {
    activeOperation = operation;
    if (operation.op === 'add_floor') {
      if (document.projectFloorPlan.floors.length >= 20) throw new McpToolError('document_limit', 'Maximum 20 floors.');
      const id = issueId(operation.ref);
      const previous = [...document.projectFloorPlan.floors].sort((a, b) => a.order - b.order).at(-1)!;
      const state = structuredClone(DEFAULT_FP); state.roomHeight = operation.height;
      document.projectFloorPlan.floors.push({ id, label: operation.label, order: previous.order + 1,
        elevation: previous.elevation + previous.state.roomHeight, visible: true, state });
      changes.push(`Added floor ${operation.label}`); continue;
    }
    const floor = document.projectFloorPlan.floors.find(item => item.id === resolve(operation.floor_id));
    if (!floor) throw new McpToolError('not_found', `Floor not found: ${operation.floor_id}`);
    const fp = floor.state;
    const themeFor = (roomId?: string) => document.sceneConfig.rooms.find(room => room.roomId === roomId)?.brandTheme;
    const roomById = (id: string) => {
      const room = fp.rooms.find(item => item.id === resolve(id));
      if (!room) throw new McpToolError('not_found', `Rectangular room not found: ${id}`);
      return room;
    };
    if (editPolygon(fp, operation, resolve, issueId,
      operation.op === 'add_wall_opening' ? openingOptions(operation.type, operation, fullMaterials) : undefined)) {
      changes.push(operation.op);
      if (operation.op === 'remove_polygon_room') document.sceneConfig.rooms = document.sceneConfig.rooms.filter(room => room.roomId !== resolve(operation.id));
      validatePolygonGeometry(fp);
      continue;
    }
    switch (operation.op) {
      case 'set_roof': {
        const roof = structuredClone(operation.roof);
        const materials = materialCatalog(fullMaterials);
        for (const setting of [roof, ...(roof.sections ?? [])]) {
          if (setting.material && !materials.some(material => material.id === setting.material && material.domains.includes('wall')))
            throw new McpToolError('unsupported_material', 'Roof finish is unavailable for this account. Search wall or exterior materials.');
        }
        for (const section of roof.sections ?? []) {
          section.floorId = resolve(section.floorId);
          if (!document.projectFloorPlan.floors.some(floor => floor.id === section.floorId))
            throw new McpToolError('not_found', `Roof section floor not found: ${section.floorId}`);
        }
        if (roof.floorVisibility) {
          roof.floorVisibility = Object.fromEntries(Object.entries(roof.floorVisibility).map(([id, visible]) => [resolve(id), visible]));
          for (const id of Object.keys(roof.floorVisibility)) if (!document.projectFloorPlan.floors.some(item => item.id === id))
            throw new McpToolError('not_found', `Roof visibility floor not found: ${id}`);
        }
        document.projectFloorPlan.roof = roof as RoofConfig;
        changes.push(`Set ${roof.type} roof with ${roof.sections?.length ?? 0} explicit sections`);
        break;
      }
      case 'repair_outdoor_surface': {
        changes.push(repairWorkspaceSurface(floor, resolve(operation.id)));
        break;
      }
      case 'add_room': {
        const id = issueId(operation.ref);
        fp.rooms.push({ id, label: operation.label, x: operation.x, z: operation.z, width: operation.width, depth: operation.depth,
          ...(operation.wall_type !== undefined && { wallType: operation.wall_type }),
          ...(operation.wall_thickness !== undefined && { wallThickness: operation.wall_thickness }) });
        changes.push(`Added room ${operation.label}`); break;
      }
      case 'add_wall':
      case 'update_wall': {
        if (operation.material_id) checkSurfaceFinish(operation.material_id, 'wall', fullMaterials);
        let segment;
        if (operation.op === 'add_wall') {
          const { start, end } = operation;
          if (Math.hypot(end.x - start.x, end.z - start.z) < .05)
            throw new McpToolError('invalid_geometry', 'A wall must be at least 0.05 m long.');
          const pointId = (point: typeof start) => {
            const existing = fp.lineNodes.find(node => Math.hypot(node.x - point.x, node.z - point.z) < .000001);
            if (existing) return existing.id;
            const id = entityId();
            fp.lineNodes.push({ id, ...point });
            return id;
          };
          const nodeIds = [pointId(start), pointId(end)];
          if (fp.lineSegments.some(wall => wall.nodeIds.some((nodeId, index) => {
            const next = wall.nodeIds[index + 1] ?? (wall.closed ? wall.nodeIds[0] : undefined);
            return nodeIds[0] === nodeId && nodeIds[1] === next || nodeIds[1] === nodeId && nodeIds[0] === next;
          }))) throw new McpToolError('invalid_geometry', 'A wall already occupies this edge. Use update_wall.');
          segment = { id: issueId(operation.ref), nodeIds, thickness: operation.wall_thickness, closed: false, wallType: 'solid' as const };
          fp.lineSegments.push(segment);
        } else {
          segment = fp.lineSegments.find(wall => wall.id === resolve(operation.id));
          if (!segment) throw new McpToolError('not_found', 'Wall not found.');
          guardEntity(segment, operation.expected_hash);
          if (operation.wall_thickness !== undefined) segment.thickness = operation.wall_thickness;
        }
        if (operation.height !== undefined) Object.assign(segment, { height: operation.height });
        if (operation.material_id) {
          const config = document.sceneConfig.rooms.find(item => item.roomId === segment.id);
          const material = operation.material_id as WallMaterial;
          const finish = { wallMaterial: material, exteriorWallMaterial: material, wallMaterialSide: 'both' as const };
          if (config) Object.assign(config, finish);
          else document.sceneConfig.rooms.push({ roomId: segment.id, ...finish });
        }
        validatePolygonGeometry(fp);
        changes.push(`${operation.op === 'add_wall' ? 'Added' : 'Updated'} wall ${segment.id}`);
        break;
      }
      case 'add_stair': {
        if (operation.material_id) checkSurfaceFinish(operation.material_id, 'stairs', fullMaterials);
        const destination = document.projectFloorPlan.floors.find(item => item.id === resolve(operation.destination_floor_id));
        if (!destination || destination.elevation <= floor.elevation)
          throw new McpToolError('invalid_geometry', 'The stair destination must be a higher floor in this project.');
        const { x, z, width, depth } = operation;
        const stair: PlacedStairs = { id: issueId(operation.ref), type: operation.type ?? 'stairs-straight', x, z, width, depth,
          rotation: operation.rotation * Math.PI / 180, openingMode: 'destination', autoCutout: true, openingOffset: 0,
          ...(operation.material_id && { materialId: operation.material_id }) };
        for (const [key, field] of Object.entries({ steps: 'steps', steps_1: 'steps1', steps_2: 'steps2', flight_width: 'flightWidth',
          landing_thickness: 'landingThickness', show_center_wall: 'showCenterWall', railing: 'railing', tread: 'tread', skirt: 'skirt' }))
          if ((operation as any)[key] !== undefined) (stair as any)[field] = structuredClone((operation as any)[key]);
        validateStair(stair, floor, destination);
        for (const finish of [stair.railing?.materialId, stair.skirt?.materialId]) if (finish) checkSurfaceFinish(finish, 'stairs', fullMaterials);
        fp.stairs.push(stair);
        changes.push(`Connected ${floor.label} to ${destination.label} with ${stair.type} and destination cutout.`);
        break;
      }
      case 'update_stair': {
        const stair = fp.stairs.find(item => item?.id === resolve(operation.id));
        if (!stair) throw new McpToolError('not_found', 'Stair not found. Read the saved stairs with get_project or get_scene.');
        guardEntity(stair, operation.expected_hash);
        if (operation.material_id !== undefined) {
          if (operation.material_id) { checkSurfaceFinish(operation.material_id, 'stairs', fullMaterials); stair.materialId = operation.material_id; }
          else delete stair.materialId;
        }
        for (const [key, field] of Object.entries({ type: 'type', x: 'x', z: 'z', width: 'width', depth: 'depth', steps: 'steps',
          steps_1: 'steps1', steps_2: 'steps2', flight_width: 'flightWidth', landing_thickness: 'landingThickness',
          show_center_wall: 'showCenterWall', railing: 'railing', tread: 'tread', skirt: 'skirt' }))
          if ((operation as any)[key] !== undefined) (stair as any)[field] = structuredClone((operation as any)[key]);
        if (operation.rotation !== undefined) stair.rotation = operation.rotation * Math.PI / 180;
        const destination = document.projectFloorPlan.floors.find(item => item.id === resolve(operation.destination_floor_id ?? stair.toLevel ?? ''));
        if (['type', 'x', 'z', 'width', 'depth', 'steps', 'steps_1', 'steps_2', 'rotation', 'destination_floor_id', 'flight_width']
          .some(key => (operation as any)[key] !== undefined)) validateStair(stair, floor, destination);
        for (const finish of [stair.railing?.materialId, stair.skirt?.materialId]) if (finish) checkSurfaceFinish(finish, 'stairs', fullMaterials);
        changes.push(`Updated geometry and finishes for ${stair.id}`);
        break;
      }
      case 'update_room': {
        const room = roomById(operation.id);
        guardEntity(room, operation.expected_hash);
        if (operation.wall_type !== undefined) room.wallType = operation.wall_type;
        for (const key of ['width', 'depth'] as const) if (operation[key] !== undefined && room.dimensionLock?.[key] !== undefined &&
          operation[key] !== room.dimensionLock[key]) throw new McpToolError('dimension_locked', `${key} is locked for room ${room.id}`);
        const dx = (operation.x ?? room.x) - room.x, dz = (operation.z ?? room.z) - room.z;
        if (dx || dz) {
          const inside = fp.furniture.filter(item => item.x >= room.x && item.x <= room.x + room.width && item.z >= room.z && item.z <= room.z + room.depth);
          if (operation.carry_contents) {
            for (const item of inside) { item.x += dx; item.z += dz; }
            for (const light of fp.lights) if (!light.indoorAnchor && light.x !== undefined && light.z !== undefined &&
              light.x >= room.x && light.x <= room.x + room.width && light.z >= room.z && light.z <= room.z + room.depth) { light.x += dx; light.z += dz; }
          }
          if (inside.length && !operation.carry_contents) throw new McpToolError('dependent_entities', 'Move the furniture separately before moving this room.');
        }
        for (const key of ['label', 'x', 'z', 'width', 'depth'] as const) {
          const value = operation[key];
          if (value !== undefined) Object.assign(room, { [key]: value });
        }
        if (operation.wall_thickness !== undefined) room.wallThickness = operation.wall_thickness;
        changes.push(`Updated room ${room.label}`); break;
      }
      case 'add_opening': {
        const room = roomById(operation.room_id), id = issueId(operation.ref);
        fp.openings.push({ id, roomId: room.id, wall: operation.wall, type: operation.type,
          variant: defaultOpeningVariant(operation.type), position: operation.position, width: operation.width, height: operation.height,
          sillHeight: operation.sill_height, swingDirection: 'inward', ...openingOptions(operation.type, operation, fullMaterials) });
        changes.push(`Added ${operation.type} to ${room.label}`); break;
      }
      case 'update_opening': {
        const opening = fp.openings.find(item => item.id === resolve(operation.id));
        if (!opening) throw new McpToolError('not_found', 'Opening not found.');
        guardEntity(opening, operation.expected_hash);
        const options = openingOptions(opening.type, operation, fullMaterials, opening);
        if (opening.segmentNodeIds && operation.position !== undefined) {
          const [a, b] = opening.segmentNodeIds.map(id => fp.lineNodes.find(node => node.id === id));
          if (!a || !b) throw new McpToolError('invalid_geometry', 'Opening wall no longer exists.');
          opening.segmentT = operation.position / Math.hypot(b.x - a.x, b.z - a.z);
        }
        Object.assign(opening, options, { width: operation.width ?? opening.width, height: operation.height ?? opening.height,
          sillHeight: operation.sill_height ?? opening.sillHeight, position: operation.position ?? opening.position });
          if (operation.is_open !== undefined) opening.isOpen = operation.is_open;
          if (operation.open_amount !== undefined) opening.openAmount = operation.open_amount;
        if (opening.segmentNodeIds) validatePolygonGeometry(fp);
        changes.push(`Updated opening ${opening.id}`); break;
      }
      case 'place_furniture': {
        if (operation.asset_id === 'lamp' || operation.asset_id === 'led_strip')
          throw new McpToolError('use_light_fixture', 'Use add_light with floor_lamp or shelf_strip instead of decorative furniture so every light source has saved power and a clickable bulb control.');
        const asset = furnitureCatalog().find(item => item.id === operation.asset_id);
        if (!asset) throw new McpToolError('unsupported_asset', 'Use an asset ID returned by search_catalog.');
        if (operation.workstation !== undefined && asset.id !== 'desk') throw new McpToolError('unsupported_asset', 'Workstation details require the desk asset.');
        if (asset.id !== 'custom_model' && operation.model_parts)
          throw new McpToolError('unsupported_asset', 'Shape assemblies require the custom_model asset.');
        if (operation.rug_finish && !isRug(asset.id)) throw new McpToolError('unsupported_material', 'Rug finishes apply only to floor-layer rugs.');
        if (operation.window_id && !isCurtain(asset.id))
          throw new McpToolError('unsupported_asset', 'window_id is supported only for curtains.');
        const mount = isCurtain(asset.id) ? curtainPlacement(fp, operation.x, operation.z,
          operation.window_id ? resolve(operation.window_id) : undefined) : undefined;
        if (isCurtain(asset.id) && !mount)
          throw new McpToolError('invalid_geometry', 'Place curtains at a vertical window or open passage with clearance for the rod.');
        const id = issueId(operation.ref);
        const room = fp.rooms.find(({ x, z, width, depth }) => operation.x >= x && operation.x <= x + width && operation.z >= z && operation.z <= z + depth);
        const theme = isCustomAsset(asset.id) ? themeFor(room?.id) : undefined;
        // Existing renderer multiplies horizontal targets by 1.3. Compensate at this boundary.
        const width = operation.width ?? (asset.id === 'custom_model' ? undefined : asset.width);
        const depth = operation.depth ?? (asset.id === 'custom_model' ? undefined : asset.depth);
        const factor = isGamingAsset(asset.id) || FURNITURE_MODELS[asset.id]?.trueScale ? 1 : FURNITURE_SIZE_MULTIPLIER;
        const item: PlacedFurniture = { id, type: asset.id as FurnitureType, x: operation.x, z: operation.z,
          rotation: 0, scale: 1,
          targetWidth: width === undefined ? undefined : width / factor,
          targetDepth: depth === undefined ? undefined : depth / factor,
          targetHeight: operation.height ?? (asset.id === 'custom_model' ? undefined : asset.height),
          modelParts: operation.model_parts, modelLabel: operation.model_label, materialId: operation.rug_finish ?? (isRug(asset.id) ? 'rug-fabric' : undefined),
          heightOffset: operation.height_offset ?? compactHome(asset.id)?.lift ?? timberline(asset.id)?.lift, workstation: operation.workstation,
          finishPalette: operation.finish_palette ?? (theme && brandFurniturePalette(theme)) };
        item.rotation = furnitureRotation(operation, item, fp);
        if (mount) Object.assign(item, mount);
        applyFurnitureMaterial(item, operation, fullMaterials);
        fp.furniture.push(item);
        changes.push(`Placed ${asset.label}`); break;
      }
      case 'move_furniture': {
        const item = fp.furniture.find(item => item.id === resolve(operation.id));
        if (!item) throw new McpToolError('not_found', 'Furniture not found.');
        if (operation.workstation !== undefined && item.type !== 'desk') throw new McpToolError('unsupported_asset', 'Workstation details require the desk asset.');
        guardEntity(item, operation.expected_hash);
        if (operation.workstation !== undefined) item.workstation = operation.workstation;
        applyFurnitureMaterial(item, operation, fullMaterials);
        if (operation.expected_position && (operation.expected_position.x !== item.x || operation.expected_position.z !== item.z))
          throw new McpToolError('entity_changed', 'The furniture has moved.',
            { id: item.id, current: { x: item.x, z: item.z }, entity_hash: payloadHash(item), retryable: true });
        const nextX = operation.x ?? item.x + (operation.delta_x ?? 0);
        const nextZ = operation.z ?? item.z + (operation.delta_z ?? 0);
        if ((operation.delta_x !== undefined || operation.delta_z !== undefined) && (Math.abs(nextX) > 1000 || Math.abs(nextZ) > 1000))
          throw new McpToolError('invalid_geometry', 'The relative move exceeds the supported coordinate bounds.');
        if (operation.rug_finish && !isRug(item.type)) throw new McpToolError('unsupported_material', 'Rug finishes apply only to floor-layer rugs.');
        if (operation.rug_finish) item.materialId = operation.rug_finish;
        if (item.type !== 'custom_model' && operation.model_parts)
          throw new McpToolError('unsupported_asset', 'Shape assemblies require the custom_model asset.');
        if (operation.model_parts) item.modelParts = operation.model_parts;
        if (operation.model_label !== undefined) item.modelLabel = operation.model_label;
        if (operation.x !== undefined || operation.delta_x !== undefined) item.x = nextX;
        if (operation.z !== undefined || operation.delta_z !== undefined) item.z = nextZ;
        if (!operation.face_toward) item.rotation = furnitureRotation(operation, item, fp);
        if (operation.face_toward) {
          const anchor = item.indoorAnchor && resolveIndoorAnchor(item.indoorAnchor, fp, new Set([item.id]));
          const center = anchor ? { ...item, x: anchor.x, z: anchor.z } : item;
          item.rotation = furnitureRotation(operation, center, fp) - (anchor?.rotation ?? 0);
        }
        const factor = isGamingAsset(item.type) || FURNITURE_MODELS[item.type]?.trueScale ? 1 : FURNITURE_SIZE_MULTIPLIER;
        if (operation.width !== undefined) item.targetWidth = operation.width / (item.scale * factor);
        if (operation.depth !== undefined) item.targetDepth = operation.depth / (item.scale * factor);
        if (operation.height !== undefined) item.targetHeight = operation.height / item.scale;
        if (operation.height_offset !== undefined) item.heightOffset = operation.height_offset;
        if (operation.finish_palette !== undefined) {
          item.finishPalette = operation.finish_palette;
          delete item.partMaterials;
        }
        changes.push(`Updated furniture ${item.id}`); break;
      }
      case 'set_room_material': {
        const room = fp.rooms.find(item => item.id === resolve(operation.room_id)) ?? fp.closedShapes.find(item => item.id === resolve(operation.room_id));
        if (!room) throw new McpToolError('not_found', 'Room not found.');
        if ('nodeIds' in room && operation.wall) throw new McpToolError('unsupported_variant', 'Polygon finishes currently apply to the whole wall perimeter.');
        checkSurfaceFinish(operation.material_id, operation.domain === 'exterior' ? 'wall' : operation.domain, fullMaterials);
        if (operation.wall && operation.domain !== 'wall') throw new McpToolError('unsupported_material', 'Specify a side only for wall materials.');
        if (operation.domain === 'wall' && !operation.wall) room.wallMaterial = operation.material_id as WallMaterial;
        let config = document.sceneConfig.rooms.find(item => item.roomId === room.id);
        if (!config) { config = { roomId: room.id }; document.sceneConfig.rooms.push(config); }
        if (operation.domain === 'floor') {
          config.floorMaterial = operation.material_id as FloorMaterial;
          if ('nodeIds' in room) room.floorMaterial = config.floorMaterial;
        }
        else if (operation.domain === 'exterior') {
          room.exteriorWallMaterial = operation.material_id as WallMaterial;
          config.exteriorWallMaterial = room.exteriorWallMaterial;
        }
        else if (operation.wall) config.wallOverrides = { ...config.wallOverrides,
          [operation.wall]: { ...config.wallOverrides?.[operation.wall], material: operation.material_id as WallMaterial } };
        else config.wallMaterial = operation.material_id as WallMaterial;
        changes.push(`Changed ${operation.domain} material for ${room.label}`); break;
      }
      case 'place_outdoor': {
        if (['crosswalk', 'dustbin', 'bench', 'mailbox'].includes(operation.type) &&
            [operation.width, operation.depth, operation.color].some(value => value !== undefined))
          throw new McpToolError('unsupported_asset', 'This outdoor object uses a fixed footprint and finish.');
        if (operation.tilt !== undefined && operation.type !== 'patio_umbrella')
          throw new McpToolError('unsupported_asset', 'Canopy tilt applies to patio umbrellas.');
        const object: PlacedOutdoorObject = { id: issueId(operation.ref), type: operation.type, x: operation.x, z: operation.z,
          rotation: operation.rotation * Math.PI / 180, scale: 1, width: operation.width, depth: operation.depth, color: operation.color,
          ...(operation.tilt !== undefined && { tilt: operation.tilt * Math.PI / 180 }),
          ...(operation.anchor && { anchor: { ...operation.anchor, targetId: resolve(operation.anchor.targetId) } }) };
        if (object.anchor) {
          const target = fp.outdoorObjects.find(item => item.id === object.anchor?.targetId);
          const valid = (object.type === 'awning' && ['facade', 'opening'].includes(object.anchor.kind)) ||
            (object.type === 'patio_umbrella' && object.anchor.kind === 'object' && target?.type === 'patio_set') ||
            (object.type === 'patio_set' && object.anchor.kind === 'terrace' && target?.type === 'terrace');
          const resolved = valid && resolveOutdoorAnchor(object, fp);
          if (!resolved) throw new McpToolError('invalid_geometry', 'Outdoor anchor must reference a compatible same-floor host.');
          Object.assign(object, { x: resolved.x, z: resolved.z, rotation: resolved.rotation });
        }
        fp.outdoorObjects.push(object);
        changes.push(`Placed ${operation.type}`); break;
      }
      case 'add_light': {
        const { type, anchor, indoor_anchor, mode } = operation;
        const fixture = lightCatalog().find(item => item.id === type)!;
        if ((indoor_anchor || mode) && (!roomRgbEnabled() || type !== 'shelf_strip'))
          throw new McpToolError('unsupported_asset', 'RGB modes and indoor anchors require the enabled shelf strip feature.');
        if (Boolean(anchor) === Boolean(indoor_anchor) || (anchor && fixture.anchor !== anchor.kind))
          throw new McpToolError('invalid_geometry', `Use one ${fixture.anchor} anchor or a compatible indoor_anchor.`);
        const defaults = LIGHT_FIXTURE_DEFAULTS[type];
        let heightOffset = operation.height ?? Math.min(defaults.heightOffset, fp.roomHeight);
        if (type !== 'outdoor_bollard' && heightOffset > fp.roomHeight)
          throw new McpToolError('invalid_geometry', 'Light height exceeds the floor ceiling height.');
        const width = type === 'shelf_strip' ? operation.width ?? 1.2 : undefined;
        if (operation.width !== undefined && width === undefined)
          throw new McpToolError('unsupported_asset', 'Width is available for shelf strips.');
        const location = indoor_anchor ? (() => {
          if (operation.height !== undefined) throw new McpToolError('invalid_geometry', 'Use the indoor anchor offset to set height.');
          const indoorAnchor = { ...indoor_anchor, targetId: resolve(indoor_anchor.targetId) };
          const location = resolveIndoorAnchor(indoorAnchor, fp);
          if (!location) throw new McpToolError('invalid_geometry', 'Light must fit a compatible same-floor indoor host.');
          if (indoorAnchor.kind === 'room_edge') {
            const room = roomById(indoorAnchor.targetId);
            if (!wallFits(room, indoorAnchor.side, indoorAnchor.position, width ?? 0))
              throw new McpToolError('invalid_geometry', 'Light does not fit its host edge.');
          } else {
            const host = fp.furniture.find(item => item.id === indoorAnchor.targetId)!;
            if (!isStripHost(host.type))
              throw new McpToolError('invalid_geometry', 'Use a desk, table or shelf as the strip host.');
            if (Math.abs(indoorAnchor.offsetX ?? 0) + (width ?? 0) / 2 > getFurnitureFootprintFor(host).w / 2)
              throw new McpToolError('invalid_geometry', 'Light does not fit across the furniture host.');
          }
          heightOffset = location.y;
          return { x: location.x, z: location.z, indoorAnchor };
        })() : anchor?.kind === 'point' ? { x: anchor.x, z: anchor.z } : (() => {
          if (!anchor) throw new McpToolError('invalid_geometry', 'A light anchor is required.');
          const room = roomById(anchor.room_id);
          if (!wallFits(room, anchor.wall, anchor.position, width ?? 0)) throw new McpToolError('invalid_geometry', 'Light does not fit its host wall.');
          return { roomId: room.id, wall: anchor.wall, position: anchor.position, facingInward: true };
        })();
        fp.lights.push({ id: issueId(operation.ref), type, ...location, width, heightOffset,
          color: operation.color ?? defaults.color, intensity: operation.intensity ?? defaults.intensity, enabled: operation.enabled,
          castShadow: operation.cast_shadow ?? false, scale: 1, ...(mode && { mode }) });
        changes.push(`Added ${fixture.label}`); break;
      }
      case 'update_light': {
        if (operation.mode !== undefined && !roomRgbEnabled()) throw new McpToolError('unavailable', 'RGB light effects are disabled. Power, brightness and color remain available.');
        const light = fp.lights.find(item => item.id === resolve(operation.id));
        if (!light) throw new McpToolError('not_found', 'Light not found.');
        guardEntity(light, operation.expected_hash);
        if (operation.mode && light.type !== 'shelf_strip') throw new McpToolError('unsupported_asset', 'RGB modes are available for shelf strips.');
        if (operation.color !== undefined) light.color = operation.color;
        if (operation.intensity !== undefined) light.intensity = operation.intensity;
        if (operation.enabled !== undefined) light.enabled = operation.enabled;
        if (operation.mode !== undefined) light.mode = operation.mode;
        changes.push(`Updated light ${light.id}`); break;
      }
      case 'set_lighting_mood': {
        if (!roomRgbEnabled()) throw new McpToolError('unavailable', 'RGB lighting moods are disabled.');
        const room = roomById(operation.room_id);
        if (!roomMoodLights(fp, room).length) throw new McpToolError('not_found', 'Add a shelf strip in this room before setting a mood.');
        fp.lights = setRoomMood(fp, room, operation.mood);
        changes.push(`Applied ${operation.mood} lighting to ${room.label}`); break;
      }
      case 'set_scene_lighting': {
        if (operation.lights_enabled !== undefined) document.sceneConfig.lightsEnabled = operation.lights_enabled;
        if (operation.ambient_intensity !== undefined) document.sceneConfig.ambientIntensity = operation.ambient_intensity;
        if (operation.sun_enabled !== undefined) document.sceneConfig.sunToolEnabled = operation.sun_enabled;
        if (operation.sun_hour !== undefined) document.sceneConfig.sunTimeOfDay = operation.sun_hour;
        changes.push('Updated scene lighting'); break;
      }
      case 'add_brand_sign': {
        const room = roomById(operation.room_id);
        const halfSignHeight = operation.width * 0.3125 / 2 + 0.02;
        if (!wallFits(room, operation.wall, operation.position, operation.width + 0.04) ||
            operation.height < halfSignHeight || operation.height + halfSignHeight > fp.roomHeight)
          throw new McpToolError('invalid_geometry', 'The sign must fit its host wall.');
        const colors = brandSignColors(themeFor(room.id) ?? DEFAULT_BRAND_THEME);
        fp.wallDecor.push({ id: issueId(operation.ref), type: 'brand_sign', roomId: room.id,
          wall: operation.wall, scale: 1, width: operation.width, position: operation.position, heightOffset: operation.height,
          facingInward: operation.facing_inward, text: operation.text, subtitle: operation.subtitle,
          backgroundColor: operation.background_color ?? colors.backgroundColor, textColor: operation.text_color ?? colors.textColor });
        changes.push(`Added brand sign ${operation.text}`); break;
      }
      case 'add_wall_art': {
        const room = roomById(operation.room_id);
        const { wall, position, width, height } = operation;
        const halfHeight = .35;
        if ((room.wallType && room.wallType !== 'solid') || !wallFits(room, wall, position, width + .1) ||
          height < halfHeight || height + halfHeight > fp.roomHeight)
          throw new McpToolError('invalid_geometry', 'The artwork must fit a solid host wall.');
        if (fp.openings.some(opening => opening.roomId === room.id && opening.wall === wall &&
          Math.abs(opening.position - position) < (opening.width + width) / 2 + .03 &&
          opening.sillHeight < height + halfHeight && opening.sillHeight + opening.height > height - halfHeight))
          throw new McpToolError('invalid_geometry', 'The artwork overlaps an opening. Choose a clear part of the wall.');
        fp.wallDecor.push({ id: issueId(operation.ref), type: 'painting', roomId: room.id, wall, position,
          heightOffset: height, width, scale: 1, facingInward: true });
        changes.push(`Added framed artwork in ${room.label}.`);
        break;
      }
      case 'set_brand_theme': {
        const room = roomById(operation.room_id);
        const { primary, secondary, accent } = operation;
        const themed = applyBrandTheme(fp, document.sceneConfig, room, { primary, secondary, accent });
        floor.state = themed.floor;
        document.sceneConfig = themed.sceneConfig;
        changes.push(`Applied brand theme to ${room.label}`); break;
      }
      case 'remove_entity': {
        const id = resolve(operation.id);
        const items = { room: fp.rooms, opening: fp.openings, furniture: fp.furniture,
          light: fp.lights, outdoor: fp.outdoorObjects, wall_decor: fp.wallDecor, stair: fp.stairs }[operation.kind];
        const index = items.findIndex(item => item.id === id);
        if (index < 0) throw new McpToolError('not_found', `${operation.kind} not found.`);
        guardEntity(items[index], operation.expected_hash);
        if (operation.kind === 'room') {
          if (fp.openings.some(item => item.roomId === id)) throw new McpToolError('dependent_entities', 'Remove the room openings first.');
          if (fp.lights.some(item => item.indoorAnchor ? item.indoorAnchor.kind === 'room_edge' && item.indoorAnchor.targetId === id : item.roomId === id) || fp.wallDecor.some(item => item.roomId === id))
            throw new McpToolError('dependent_entities', 'Remove the room wall lights and decor first.');
          document.sceneConfig.rooms = document.sceneConfig.rooms.filter(item => item.roomId !== id);
        }
        if (operation.kind === 'furniture' && fp.lights.some(item => item.indoorAnchor && item.indoorAnchor.kind !== 'room_edge' && item.indoorAnchor.targetId === id))
          throw new McpToolError('dependent_entities', 'Remove lights mounted to this furniture first.');
        items.splice(index, 1); changes.push(`Removed ${operation.kind} ${id}`); break;
      }
    }
    if ([fp.rooms, fp.furniture, fp.openings, fp.lights, fp.outdoorObjects, fp.wallDecor].reduce((total, items) => total + items.length, 0) > 2000)
      throw new McpToolError('document_limit', 'Maximum 2000 managed entities per floor.');
  }
  } catch (error) {
    if (error instanceof McpToolError && activeOperation) throw new McpToolError(error.code, error.message, {
      ...(error.details && typeof error.details === 'object' && !Array.isArray(error.details) ? error.details : { cause: error.details }),
      operation_index: operations.indexOf(activeOperation), op: activeOperation.op,
      ...('ref' in activeOperation && { ref: activeOperation.ref }),
      ...('floor_id' in activeOperation && { floor_id: activeOperation.floor_id }),
    });
    throw error;
  }
  for (const floor of document.projectFloorPlan.floors) {
    const fp = floor.state;
    if (fp.rooms.length + fp.closedShapes.length + fp.lineSegments.length + fp.furniture.length + fp.openings.length + fp.lights.length + fp.outdoorObjects.length + fp.wallDecor.length + fp.stairs.length > 2000)
      throw new McpToolError('document_limit', 'Maximum 2000 managed entities per floor.');
  }
  const diagnostics = validateDocument(document);
  const errorKey = (item: Diagnostic, state: DesignDocument) => {
    const floor = state.projectFloorPlan.floors.find(floor => floor.id === item.floor_id);
    const entity = floor && [...floor.state.rooms, ...floor.state.openings].find(entity => entity.id === item.entity_id);
    const host = entity && 'roomId' in entity ? floor?.state.rooms.find(room => room.id === entity.roomId) : undefined;
    return payloadHash({ item, entity, host, height: floor?.state.roomHeight });
  };
  const existingErrors = new Set(validateDocument(source).filter(item => item.severity === 'error').map(item => errorKey(item, source)));
  const errors = diagnostics.filter(item => item.severity === 'error' && !existingErrors.has(errorKey(item, document)));
  if (errors.length) throw new McpToolError('invalid_geometry', 'The batch produces invalid geometry.', errors);
  return { document, refs, changes, diagnostics };
}

export function summarize(document: DesignDocument) {
  const withHash = <T,>(item: T) => ({ ...item, entity_hash: payloadHash(item) });
  return { revision: document.revision, units: 'metres', style_profile: document.projectFloorPlan.styleProfile,
    roof: document.projectFloorPlan.roof, ground_material: document.sceneConfig.groundMaterial, scene_lighting: { ambient_intensity: document.sceneConfig.ambientIntensity,
    sun_enabled: document.sceneConfig.sunToolEnabled, sun_hour: document.sceneConfig.sunTimeOfDay }, floors: document.projectFloorPlan.floors.map(floor => ({
    id: floor.id, label: floor.label, elevation: floor.elevation, height: floor.state.roomHeight,
    rooms: floor.state.rooms.map(room => {
      const config = document.sceneConfig.rooms.find(entry => entry.roomId === room.id);
      return { ...withHash(room), area_m2: room.width * room.depth, brand_theme: config?.brandTheme,
        surface_finishes: { floor: config?.floorMaterial ?? document.sceneConfig.globalFloorMaterial,
          wall: config?.wallMaterial ?? room.wallMaterial ?? document.sceneConfig.globalWallMaterial ?? 'paint',
          wall_color: config?.wallColor, wall_overrides: config?.wallOverrides, facade: config?.exteriorWallMaterial ?? room.exteriorWallMaterial,
          baseboard_color: config?.baseboardColor, ceiling_color: config?.ceilingColor } };
    }),
    polygon_rooms: floor.state.closedShapes.map(withHash), wall_nodes: floor.state.lineNodes.map(withHash),
    wall_segments: floor.state.lineSegments.map(withHash),
    openings: floor.state.openings.map(withHash), furniture: floor.state.furniture.map(item => {
      const dimensions = isCustomAsset(item.type) ? customFurnitureSize(item, item.type) : undefined;
      const factor = isGamingAsset(item.type) || FURNITURE_MODELS[item.type]?.trueScale ? 1 : FURNITURE_SIZE_MULTIPLIER;
      return { ...withHash(item), rotation: item.rotation * 180 / Math.PI,
        targetWidth: item.targetWidth === undefined ? undefined : item.targetWidth * factor,
        targetDepth: item.targetDepth === undefined ? undefined : item.targetDepth * factor,
        ...(dimensions && { dimensions: { width: dimensions[0], height: dimensions[1], depth: dimensions[2] } }) };
    }),
    stairs: floor.state.stairs.filter(stair => typeof stair?.id === 'string').map(stair => ({
      ...withHash(stair), rotation: stair.rotation * 180 / Math.PI, material_id: stair.materialId, destination_floor_id: stair.toLevel,
    })),
    lights: floor.state.lights.map(withHash), wall_decor: floor.state.wallDecor.map(withHash),
    outdoor: positionedOutdoorObjects(floor.state).map((item, index) => ({ ...item,
      entity_hash: payloadHash(floor.state.outdoorObjects[index] ?? item), rotation: item.rotation * 180 / Math.PI,
      ...(item.tilt !== undefined && { tilt: item.tilt * 180 / Math.PI }) })),
    other_entities: { polygon_rooms: floor.state.closedShapes.length, wall_segments: floor.state.lineSegments.length,
      stairs: floor.state.stairs.length, lights: floor.state.lights.length, outdoor: floor.state.outdoorObjects.length },
  })) };
}
