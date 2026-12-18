import { seatFront } from '@/components/workspace/lib/furniture-transform';
import { isWalkableTimberlineLayer, timberline } from '@/components/workspace/lib/timberline';
import { compactHome } from '@/components/workspace/lib/compact-homes';
import { isCurtain } from '@/components/workspace/lib/curtain-placement';
import { MATERIAL_REGISTRY, type EditorOpening, type EditorRoom, type FloorPlanState } from '@/components/workspace/lib/constants';
import { furnitureIntersectsWallSegment, furnitureToRect, rotRectsOverlap, type RotRect } from '@/components/workspace/lib/collision';
import type { Floor } from '@/components/workspace/lib/floor-data';
import { customFurnitureSize, getFurnitureFootprintFor } from '@/components/workspace/lib/furniture-constants';
import { isRug } from '@/components/workspace/lib/gaming-catalog';
import { furnitureHeight, positionedFurniture } from '@/components/workspace/lib/indoor-anchors';
import { isCustomAsset } from '@/components/workspace/lib/custom-furniture';
import { resolveLightTransform } from '@/components/workspace/lib/lights/resolveLightPosition';
import { lightIsOn, poweredLight } from '@/components/workspace/lib/light-power';
import { facadePoint, positionedOutdoorObjects } from '@/components/workspace/lib/outdoor-anchors';
import { outdoorFootprint } from '@/components/workspace/lib/outdoor-constants';
import type { DesignDocument } from './document';
import { payloadHash } from './payload-hash';
import { McpToolError } from './errors';

export const SCENE_FIELDS = ['rooms', 'openings', 'furniture', 'lights', 'walls', 'outdoor', 'stairs', 'wall_decor'] as const;
export const LAYOUT_RULES = ['collisions', 'door_swing', 'window_blocking', 'walkway', 'seat_clearance', 'out_of_bounds',
  'bare_surfaces', 'lighting', 'floating', 'wall_intersection', 'rug_alignment', 'plan_readability', 'dining_seating', 'lounge_seating'] as const;
type SceneField = typeof SCENE_FIELDS[number];
type Rule = typeof LAYOUT_RULES[number];
type Point = { x: number; z: number };
type Side = EditorOpening['wall'];
type Edge = { a: Point; b: Point };
type Zone = { id: string; name: string; polygon: Point[]; rect?: EditorRoom; floorMaterial?: string; wallMaterial?: string;
  wallOverrides?: Record<string, { material?: string }> };
type Item = { id: string; type: string; box: RotRect; bottom: number; top: number; material?: string; materialTint?: string; anchor?: string; front?: Point };
export type Issue = { rule: Rule; severity: 'warning' | 'error'; floor_id: string; entity_ids: string[]; fix_hint: string };
const SIDES = ['north', 'east', 'south', 'west'] as const;
const EPSILON = .02;
const WALKWAY = .8;
const SEAT_CLEARANCE = .9;
const RESPONSE_BYTES = 24000;
const MAX_ISSUES = 100;
const seats = /chair|sofa|bench|stool|recliner|bean_bag|banquette|timberline_booth/;
const boothSeats = /^(cafe_banquette|studio_dining_banquette|timberline_booth)$/;
const diningSeats = /^(chair|studio_chair_.+)$/;
const diningTables = /^(dining_table|studio_dining_(?!banquette$).+)$/;
const loungeSeats = /^(sofa(?:_.*)?|single_sofa|lounge_recliner|armchair_.+)$/;

const edges = (polygon: Point[]): Edge[] => polygon.map((a, i) => ({ a, b: polygon[(i + 1) % polygon.length] }));
const boxPoint = (box: RotRect, x: number, z: number): Point => ({
  x: box.cx + x * Math.cos(box.rotation) - z * Math.sin(box.rotation),
  z: box.cz + x * Math.sin(box.rotation) + z * Math.cos(box.rotation),
});
const boxCorners = (box: RotRect) => [boxPoint(box, -box.hw, -box.hd), boxPoint(box, box.hw, -box.hd),
  boxPoint(box, box.hw, box.hd), boxPoint(box, -box.hw, box.hd)];
const aabb = (box: RotRect) => {
  const c = Math.abs(Math.cos(box.rotation)), s = Math.abs(Math.sin(box.rotation));
  const x = c * box.hw + s * box.hd, z = s * box.hw + c * box.hd;
  return { minX: box.cx - x, maxX: box.cx + x, minZ: box.cz - z, maxZ: box.cz + z };
};
const center = (box: RotRect): Point => ({ x: box.cx, z: box.cz });
const overlap = (a: Item, b: Item) => Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom) > EPSILON;
const round = (value: number) => Math.round(value * 1000) / 1000;
const clamp = (value: number, lower: number, upper: number) => Math.max(lower, Math.min(upper, value));

export function pointInPolygon(point: Point, polygon: Point[]) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    const cross = (b.x - a.x) * (point.z - a.z) - (b.z - a.z) * (point.x - a.x);
    if (Math.abs(cross) < 1e-6 && point.x >= Math.min(a.x, b.x) - 1e-6 && point.x <= Math.max(a.x, b.x) + 1e-6
      && point.z >= Math.min(a.z, b.z) - 1e-6 && point.z <= Math.max(a.z, b.z) + 1e-6) return true;
    if ((a.z > point.z) !== (b.z > point.z) && point.x < (b.x - a.x) * (point.z - a.z) / (b.z - a.z) + a.x) hit = !hit;
  }
  return hit;
}

export function zones(fp: FloorPlanState): Zone[] {
  const nodes = new Map(fp.lineNodes.map(node => [node.id, node]));
  const rectangles = fp.rooms.map(room => ({ id: room.id, name: room.label, rect: room, polygon: [
    { x: room.x, z: room.z }, { x: room.x + room.width, z: room.z },
    { x: room.x + room.width, z: room.z + room.depth }, { x: room.x, z: room.z + room.depth },
  ] }));
  const polygons = fp.closedShapes.flatMap(shape => {
    if (typeof shape?.id !== 'string' || !Array.isArray(shape.nodeIds) || shape.nodeIds.length < 3) return [];
    const polygon = shape.nodeIds.map(id => nodes.get(id));
    return polygon.some(point => !point) ? [] : [{ id: shape.id, name: typeof shape.label === 'string' ? shape.label : 'Polygon room',
      polygon: polygon as Point[], floorMaterial: shape.floorMaterial, wallMaterial: shape.wallMaterial,
      wallOverrides: shape.wallOverrides }];
  });
  return [...rectangles, ...polygons];
}

export function furniture(fp: FloorPlanState): Item[] {
  return fp.furniture.map(raw => {
    const item = positionedFurniture(raw, fp);
    const bottom = item.heightOffset ?? 0;
    const height = isCustomAsset(item.type) ? customFurnitureSize(item, item.type)[1] : furnitureHeight(item);
    return { id: item.id, type: item.type, box: furnitureToRect(item.x, item.z, item.rotation, getFurnitureFootprintFor(item)),
      bottom, top: bottom + height, material: item.materialId, materialTint: item.materialTint, anchor: raw.indoorAnchor?.targetId, front: seatFront(item) };
  });
}

export function lineWalls(fp: FloorPlanState) {
  const nodes = new Map(fp.lineNodes.map(node => [node.id, node]));
  return fp.lineSegments.flatMap(segment => segment.nodeIds.flatMap((id, i) => {
    const next = segment.nodeIds[i + 1] ?? (segment.closed ? segment.nodeIds[0] : undefined);
    const a = nodes.get(id), b = next ? nodes.get(next) : undefined;
    return a && b && a !== b ? [{ id: segment.id, a, b, thickness: segment.thickness, type: segment.wallType, height: segment.height }] : [];
  }));
}

export function openingFrames(fp: FloorPlanState) {
  const rooms = new Map(fp.rooms.map(room => [room.id, room]));
  const nodes = new Map(fp.lineNodes.map(node => [node.id, node]));
  return fp.openings.flatMap(opening => {
    const room = rooms.get(opening.roomId);
    if (opening.segmentNodeIds) {
      const a = nodes.get(opening.segmentNodeIds[0]), b = nodes.get(opening.segmentNodeIds[1]);
      if (!a || !b || a === b) return [];
      const t = opening.segmentT ?? 0, rotation = Math.atan2(b.z - a.z, b.x - a.x);
      return [{ opening, point: { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t },
        rotation, inward: 1, onSegment: true }];
    }
    if (!room) return [];
    const point = facadePoint(room, opening.wall, opening.position);
    const horizontal = opening.wall === 'north' || opening.wall === 'south';
    return [{ opening, point, rotation: horizontal ? 0 : Math.PI / 2, inward: horizontal ? -point.nz : point.nx,
      onSegment: false }];
  });
}

export function roomFinishes(document: DesignDocument, zone: Zone) {
  const config = document.sceneConfig.rooms.find(room => room.roomId === zone.id);
  const baseWall = config?.wallMaterial ?? zone.rect?.wallMaterial ?? zone.wallMaterial ?? document.sceneConfig.globalWallMaterial ?? 'paint';
  const walls: Record<string, string> = zone.rect ? Object.fromEntries(SIDES.map(side => [side, config?.wallOverrides?.[side]?.material ?? baseWall])) :
    { base: baseWall, ...Object.fromEntries(Object.entries(zone.wallOverrides ?? {}).slice(0, 12)
      .filter(([, override]) => typeof override?.material === 'string').map(([edge, override]) => [edge, override.material])) };
  return { floor: config?.floorMaterial ?? zone.floorMaterial ?? document.sceneConfig.globalFloorMaterial ?? 'plain', walls,
    exterior: config?.exteriorWallMaterial ?? zone.rect?.exteriorWallMaterial,
    ceiling_color: config?.ceilingColor };
}

export function unfinishedRoomSurfaces(document: DesignDocument, zone: Zone) {
  const config = document.sceneConfig.rooms.find(room => room.roomId === zone.id);
  const known = (id?: string) => !!id && Object.hasOwn(MATERIAL_REGISTRY, id);
  const floor = config?.floorMaterial ?? zone.floorMaterial ?? document.sceneConfig.globalFloorMaterial;
  const base = config?.wallMaterial ?? zone.rect?.wallMaterial ?? zone.wallMaterial ?? document.sceneConfig.globalWallMaterial;
  const floorMissing = floor === 'plain' || !known(floor);
  const wallsMissing = zone.rect?.wallType === 'open' ? 0 : zone.rect
    ? SIDES.filter(side => !known(config?.wallOverrides?.[side]?.material ?? base)).length
    : Number(!known(base));
  return { floorMissing, wallsMissing };
}

function sceneEntries(document: DesignDocument, floor: Floor, selected: Set<SceneField>) {
  const fp = floor.state;
  const all: { field: SceneField; id: string; [key: string]: unknown }[] = [];
  if (selected.has('rooms')) for (const room of zones(fp)) {
    all.push({ field: 'rooms', id: room.id, type: room.rect ? 'rectangle' : 'polygon', entity_hash: payloadHash(room.rect ?? fp.closedShapes.find(shape => shape.id === room.id)), label: room.name.slice(0, 120),
      ...(room.rect ? { x: room.rect.x, z: room.rect.z, width: room.rect.width, depth: room.rect.depth } :
        { ...size(room), vertex_count: room.polygon.length, vertices: room.polygon, node_ids: fp.closedShapes.find(shape => shape.id === room.id)?.nodeIds }),
      height: fp.roomHeight, materials: roomFinishes(document, room) });
  }
  if (selected.has('openings')) {
    const frames = new Map(openingFrames(fp).map(frame => [frame.opening.id, frame.point]));
    for (const opening of fp.openings) {
      all.push({ field: 'openings', id: opening.id, type: opening.type, room_id: opening.roomId, wall: opening.wall,
        ...frames.get(opening.id), width: opening.width, height: opening.height, y: opening.sillHeight, material_id: opening.material,
        variant: opening.variant, arch_rise: opening.archRise, entity_hash: payloadHash(opening) });
    }
  }
  if (selected.has('furniture')) for (const item of furniture(fp)) {
    all.push({ field: 'furniture', id: item.id, type: item.type, ...center(item.box), y: item.bottom, width: item.box.hw * 2,
      depth: item.box.hd * 2, height: item.top - item.bottom, rotation: round(item.box.rotation * 180 / Math.PI),
      material_id: item.material, material_tint: item.materialTint, anchor_id: item.anchor,
      ...(item.front && { facing_direction: { x: round(item.front.x) || 0, z: round(item.front.z) || 0 } }) });
  }
  if (selected.has('lights')) for (const light of fp.lights) {
    const transform = light.type === 'string_lights' ? undefined : resolveLightTransform(light, fp);
    all.push({ field: 'lights', id: light.id, type: light.type, room_id: light.roomId, x: transform?.pos[0], y: transform?.pos[1],
      z: transform?.pos[2], intensity: light.intensity, color: light.color, mode: light.mode,
      enabled: light.enabled !== false, is_on: document.sceneConfig.lightsEnabled !== false && lightIsOn(light),
      effective_intensity: poweredLight(light, document.sceneConfig.lightsEnabled !== false).intensity, entity_hash: payloadHash(light) });
  }
  if (selected.has('walls')) for (const wall of fp.lineSegments) {
    const config = document.sceneConfig.rooms.find(item => item.roomId === wall.id);
    all.push({ field: 'walls', id: wall.id, type: wall.wallType ?? 'solid', thickness: wall.thickness, height: wall.height ?? fp.roomHeight,
      material_id: config?.wallMaterial, exterior_material_id: config?.exteriorWallMaterial, entity_hash: payloadHash(wall),
      node_count: wall.nodeIds.length, node_ids: wall.nodeIds, closed: wall.closed,
      vertices: wall.nodeIds.map(id => fp.lineNodes.find(node => node.id === id)) });
  }
  if (selected.has('outdoor')) for (const item of positionedOutdoorObjects(fp)) {
    const size = outdoorFootprint(item);
    all.push({ field: 'outdoor', id: item.id, type: item.type, x: item.x, z: item.z, width: size.w * item.scale,
      depth: size.d * item.scale, rotation: round(item.rotation * 180 / Math.PI), material_id: item.materialId });
  }
  if (selected.has('stairs')) for (const item of fp.stairs) {
    if (typeof item?.id === 'string') all.push({ field: 'stairs', id: item.id, type: item.type, x: item.x, z: item.z,
      width: item.width, depth: item.depth, rotation: round(item.rotation * 180 / Math.PI),
      rise: item.rise, steps: item.steps, steps_1: item.steps1, steps_2: item.steps2, material_id: item.materialId,
      railing: item.railing, tread: item.tread, skirt: item.skirt, flight_width: item.flightWidth, landing_thickness: item.landingThickness, show_center_wall: item.showCenterWall,
      destination_floor_id: item.toLevel, entity_hash: payloadHash(item) });
  }
  if (selected.has('wall_decor')) for (const item of fp.wallDecor) {
    all.push({ field: 'wall_decor', id: item.id, type: item.type, room_id: item.roomId, wall: item.wall, position: item.position });
  }
  return all.map(item => ({ ...item, floor_id: floor.id }));
}

function floorsFor(document: DesignDocument, floorId?: string) {
  if (floorId === undefined) return document.projectFloorPlan.floors;
  const floor = document.projectFloorPlan.floors.find(item => item.id === floorId);
  if (!floor) throw new McpToolError('not_found', 'Floor not found.');
  return [floor];
}

export function getScene(document: DesignDocument, options: { floor?: string; fields?: SceneField[]; cursor?: number | string; limit?: number }) {
  const floors = floorsFor(document, options.floor);
  const selected = new Set(options.fields ?? SCENE_FIELDS);
  const entries = floors.flatMap(floor => sceneEntries(document, floor, selected));
  const binding = payloadHash({ revision: document.revision, document, floor: options.floor, fields: [...selected].sort() });
  let cursor = 0;
  if (typeof options.cursor === 'string') {
    try {
      const decoded = JSON.parse(Buffer.from(options.cursor, 'base64url').toString());
      if (decoded.binding !== binding || !Number.isSafeInteger(decoded.offset) || decoded.offset < 0) throw new Error();
      cursor = decoded.offset;
    } catch { throw new McpToolError('revision_conflict', 'Scene or filters changed. Restart pagination.'); }
  } else if (options.cursor !== undefined) {
    throw new McpToolError('invalid_input', 'Use the opaque next_cursor returned by get_scene.');
  }
  const limit = options.limit ?? 50;
  const returned: typeof entries = [];
  let bytes = 0;
  for (const item of entries.slice(cursor, cursor + limit)) {
    const itemBytes = Buffer.byteLength(JSON.stringify(item)) + 1;
    if (bytes + itemBytes > RESPONSE_BYTES) break;
    bytes += itemBytes;
    returned.push(item);
  }
  if (!returned.length && cursor < entries.length) throw new McpToolError('response_limit', 'An entity exceeds the scene response limit. Select a different entity family.');
  return { revision: document.revision, units: 'metres', entities: returned,
    next_cursor: cursor + returned.length < entries.length ? Buffer.from(JSON.stringify({ binding, offset: cursor + returned.length })).toString('base64url') : null };
}

function zoneBounds(zone: Zone) {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity, twiceArea = 0;
  for (const { a, b } of edges(zone.polygon)) {
    minX = Math.min(minX, a.x); minZ = Math.min(minZ, a.z);
    maxX = Math.max(maxX, a.x); maxZ = Math.max(maxZ, a.z);
    twiceArea += a.x * b.z - a.z * b.x;
  }
  return { x: minX, z: minZ, width: round(maxX - minX), depth: round(maxZ - minZ), area_m2: round(Math.abs(twiceArea) / 2) };
}

function size(zone: Zone) {
  const { width, depth, area_m2 } = zoneBounds(zone);
  return { width, depth, area_m2 };
}

export function roomLights(fp: FloorPlanState, zone: Zone) {
  return fp.lights.filter(light => {
    if (light.type === 'string_lights') {
      const path = new Set(light.pathNodeIds ?? []);
      return fp.lineNodes.some(node => path.has(node.id) && pointInPolygon(node, zone.polygon));
    }
    if (light.x === undefined && light.z === undefined && !light.roomId && !light.segmentNodeIds && !light.indoorAnchor) return false;
    const transform = resolveLightTransform(light, fp);
    return transform ? pointInPolygon({ x: transform.pos[0], z: transform.pos[2] }, zone.polygon) : light.roomId === zone.id;
  });
}

function remainingSpans(length: number, intervals: [number, number][]) {
  const free: [number, number][] = [];
  let from = 0;
  for (const [a, b] of intervals.sort(([x], [y]) => x - y)) {
    const start = clamp(a, 0, length), end = clamp(b, 0, length);
    if (start - from > EPSILON) free.push([from, start]);
    from = Math.max(from, end);
  }
  if (length - from > EPSILON) free.push([from, length]);
  return free;
}

function edgeIntervals(edge: Edge, frames: ReturnType<typeof openingFrames>) {
  const { a, b } = edge, length = Math.hypot(b.x - a.x, b.z - a.z);
  if (length < EPSILON) return { length, intervals: [] as [number, number][] };
  const tx = (b.x - a.x) / length, tz = (b.z - a.z) / length;
  const intervals = frames.flatMap(({ opening, point, rotation }): [number, number][] => {
    if (opening.type === 'railing') return [];
    const dx = point.x - a.x, dz = point.z - a.z;
    if (Math.abs(dx * tz - dz * tx) > EPSILON || Math.abs(Math.cos(rotation) * tx + Math.sin(rotation) * tz) < .999) return [];
    const position = dx * tx + dz * tz;
    return [[position - opening.width / 2, position + opening.width / 2]];
  });
  return { length, intervals };
}

function onZoneEdge(frame: ReturnType<typeof openingFrames>[number], zone: Zone) {
  if (!frame.onSegment) return frame.opening.roomId === zone.id;
  return edges(zone.polygon).some(edge => edgeIntervals(edge, [frame]).intervals.some(([from, to]) => from < Math.hypot(edge.b.x - edge.a.x, edge.b.z - edge.a.z) && to > 0));
}

function estimateFreeArea(zone: Zone, contents: Item[], area: number) {
  const layers = contents.filter(item => isWalkableTimberlineLayer(item.type, item.bottom, item.top));
  const blocked = contents.filter(item => !isRug(item.type) && !layers.includes(item) &&
    (item.bottom < EPSILON || layers.some(layer => Math.abs(item.bottom - layer.top) < EPSILON &&
      rotRectsOverlap(item.box, layer.box))));
  return round(Math.max(0, area - blocked.reduce((sum, item) => sum + item.box.hw * item.box.hd * 4, 0)));
}

export function getRoomSummary(document: DesignDocument, roomId: string, floorId?: string) {
  for (const floor of floorsFor(document, floorId)) {
    const fp = floor.state;
    const zone = zones(fp).find(room => room.id === roomId);
    if (!zone) continue;
    const dimensions = size(zone);
    const openings = openingFrames(fp).filter(frame => onZoneEdge(frame, zone));
    const contents = furniture(fp).filter(item => pointInPolygon(center(item.box), zone.polygon));
    const otherContents = [...fp.wallDecor.filter(item => item.roomId === zone.id),
      ...fp.stairs.filter(item => typeof item?.id === 'string' && pointInPolygon(item, zone.polygon))];
    const lights = roomLights(fp, zone);
    const free = zone.rect?.wallType === 'open' || zone.rect?.wallType === 'railing' ? [] : edges(zone.polygon).flatMap((edge, index) => {
      const { length, intervals } = edgeIntervals(edge, openings);
      return remainingSpans(length, intervals).map(([start, end]) => ({
        edge: zone.rect ? SIDES[index] : index,
        start: { x: round(edge.a.x + (edge.b.x - edge.a.x) * start / length), z: round(edge.a.z + (edge.b.z - edge.a.z) * start / length) },
        end: { x: round(edge.a.x + (edge.b.x - edge.a.x) * end / length), z: round(edge.a.z + (edge.b.z - edge.a.z) * end / length) },
        length: round(end - start),
      }));
    });
    return { revision: document.revision, floor_id: floor.id, room_id: zone.id, label: zone.name.slice(0, 120),
      dimensions: { ...dimensions, height: fp.roomHeight }, finishes: roomFinishes(document, zone),
      zones: [{ id: zone.id, label: zone.name.slice(0, 120) }], free_floor_area_estimate_m2: estimateFreeArea(zone, contents, dimensions.area_m2),
      free_wall_segments: free.slice(0, 20), free_wall_segment_count: free.length,
      openings: openings.slice(0, 20).map(({ opening }) => ({
        id: opening.id, type: opening.type, width: opening.width, height: opening.height, wall: opening.wall,
      })), opening_count: openings.length,
      contents: [...contents, ...otherContents].slice(0, 40).map(item => ({ id: item.id, type: item.type })),
      content_count: contents.length + otherContents.length,
      lighting: { ambient_intensity: document.sceneConfig.ambientIntensity, fixture_count: lights.length,
        lights_enabled: document.sceneConfig.lightsEnabled !== false,
        active_count: document.sceneConfig.lightsEnabled === false ? 0 : lights.filter(lightIsOn).length,
        fixtures: lights.slice(0, 20).map(light => ({ id: light.id, type: light.type, enabled: light.enabled !== false,
          intensity: light.intensity, is_on: document.sceneConfig.lightsEnabled !== false && lightIsOn(light) })) },
    };
  }
  throw new McpToolError('not_found', 'Room not found in the selected project.');
}

function strip(frame: ReturnType<typeof openingFrames>[number], width: number, depth: number, offset: number) {
  const box = { cx: frame.point.x, cz: frame.point.z, hw: width / 2, hd: depth / 2, rotation: frame.rotation };
  const { x, z } = boxPoint(box, 0, offset * frame.inward);
  return { ...box, cx: x, cz: z };
}

function approachBlocker(frame: ReturnType<typeof openingFrames>[number], ground: Item[]) {
  const border = Math.max(0, (frame.opening.width - WALKWAY) / 2);
  const approach = strip(frame, WALKWAY, WALKWAY, WALKWAY / 2);
  const offsets = border > EPSILON ? [-border, -border / 2, 0, border / 2, border] : [0];
  let blocker: Item | undefined;
  for (const offset of offsets) {
    const location = boxPoint(approach, offset, 0);
    const hit = ground.find(item => rotRectsOverlap(item.box, { ...approach, cx: location.x, cz: location.z }));
    if (!hit) return;
    blocker ??= hit;
  }
  return blocker;
}

function doorSwingOverlaps(frame: ReturnType<typeof openingFrames>[number], item: Item) {
  const { opening } = frame;
  const variant = opening.variant ?? 'door-swing-single';
  if (!variant.startsWith('door-swing') && variant !== 'door-pivot') return false;
  const double = variant.startsWith('door-swing-double') || variant === 'door-pivot';
  const radius = double ? opening.width / 2 : opening.width;
  const direction = frame.inward * (opening.swingDirection === 'outward' ? -1 : 1);
  for (const hinge of double && variant !== 'door-pivot' ? [-1, 1] : [-1]) {
    const { x, z } = boxPoint(strip(frame, 0, 0, 0), variant === 'door-pivot' ? 0 : hinge * opening.width / 2, 0);
    for (let step = 0; step <= 12; step++) {
      const angle = step / 12 * (Math.PI / 2);
      const rotation = frame.rotation + Math.atan2(direction * Math.sin(angle), -hinge * Math.cos(angle));
      if (furnitureIntersectsWallSegment(item.box, x, z, x + radius * Math.cos(rotation), z + radius * Math.sin(rotation), .025)) return true;
    }
  }
  return false;
}

function wallOverlap(item: Item, edge: Edge, thickness: number, frames: ReturnType<typeof openingFrames>, inset = 0) {
  const dx = edge.b.x - edge.a.x, dz = edge.b.z - edge.a.z;
  const span = Math.hypot(dx, dz);
  if (span < EPSILON) return false;
  const x = edge.a.x - dz / span * inset, z = edge.a.z + dx / span * inset;
  if (!furnitureIntersectsWallSegment(item.box, x, z, x + dx, z + dz, thickness)) return false;
  const { length, intervals } = edgeIntervals(edge, frames.filter(({ opening, rotation }) =>
    Math.abs(Math.sin(rotation - Math.atan2(dz, dx))) < .001 &&
    item.bottom >= opening.sillHeight - EPSILON && item.top <= opening.sillHeight + opening.height + EPSILON));
  return remainingSpans(length, intervals).some(([from, to]) => furnitureIntersectsWallSegment(item.box,
    x + dx * from / length, z + dz * from / length, x + dx * to / length, z + dz * to / length, thickness));
}

export function checkLayout(document: DesignDocument, options: { floor?: string; rules?: Rule[] } = {}) {
  const rules = new Set<Rule>(options.rules ?? LAYOUT_RULES);
  const issues: Issue[] = [];
  let truncated = false;
  let issueBytes = 0;
  for (const floor of floorsFor(document, options.floor)) {
    const fp = floor.state;
    const add = (rule: Rule, severity: Issue['severity'], ids: string[], fix_hint: string) => {
      const issue = { rule, severity, floor_id: floor.id, entity_ids: ids, fix_hint };
      const bytes = Buffer.byteLength(JSON.stringify(issue)) + 1;
      if (issues.length >= MAX_ISSUES || issueBytes + bytes > RESPONSE_BYTES) { truncated = true; return; }
      issues.push(issue);
      issueBytes += bytes;
    };
    const rooms = zones(fp);
    const items = furniture(fp);
    const obstacles = items.filter(item => !isRug(item.type));
    const ground = obstacles.filter(item => item.bottom < WALKWAY &&
      !isWalkableTimberlineLayer(item.type, item.bottom, item.top));
    const frames = openingFrames(fp);
    const lineEdges = rules.has('wall_intersection') ? lineWalls(fp).filter(wall => wall.type !== 'open' && wall.type !== 'railing')
      .map(wall => ({ ...wall, inset: 0 })) : [];
    const roomEdges = rules.has('wall_intersection') ? rooms.filter(room => room.rect && room.rect.wallType !== 'open' && room.rect.wallType !== 'railing')
      .flatMap(room => {
        const thickness = room.rect?.wallThickness ?? .15;
        return edges(room.polygon).map(edge => ({ ...edge, id: room.id, thickness, inset: thickness / 2 }));
      }) : [];
    const wallEdges = [...roomEdges, ...lineEdges];

    for (const item of items) {
      const point = center(item.box);
      if (rules.has('out_of_bounds') && rooms.length && !boxCorners(item.box).every(corner => rooms.some(zone => pointInPolygon(corner, zone.polygon)))) {
        add('out_of_bounds', 'warning', [item.id], 'Move the entire footprint within the intended room or use an outdoor object.');
      }
      if (rules.has('floating') && item.bottom > .08 && !item.anchor && !compactHome(item.type)?.lift && !timberline(item.type)?.lift &&
        !/wall|ceiling|painting|mirror|chimney|led_strip|blind|poster|neon|ledge|panel/.test(item.type) &&
        !obstacles.some(host => host.id !== item.id && Math.abs(host.top - item.bottom) < .12 && rotRectsOverlap(item.box, host.box))) {
        add('floating', 'warning', [item.id], 'Lower the item or place it on a supported surface with a valid anchor.');
      }
      if (rules.has('wall_intersection') && !isRug(item.type)) {
        const hit = wallEdges.find(edge => edge.id !== item.anchor && wallOverlap(item, edge, edge.thickness, frames, edge.inset));
        if (hit) add('wall_intersection', 'error', [item.id, hit.id], 'Move the item away from the solid wall section.');
      }
      const facing = item.front;
      if (rules.has('seat_clearance') && facing) {
        const approach = (depth: number, sign: number): RotRect => ({ ...item.box,
          cx: item.box.cx + sign * (item.box.hd + depth / 2) * facing.x,
          cz: item.box.cz + sign * (item.box.hd + depth / 2) * facing.z,
          rotation: Math.atan2(-facing.x, facing.z), hd: depth / 2 });
        const front = approach(SEAT_CLEARANCE, 1);
        const tables = ground.filter(other => diningTables.test(other.type) || /^(desk|work_surface|cafe_counter|gaming_desk)$/.test(other.type));
        const movableChair = /^(studio_chair_.+|chair|desk_chair|gaming_chair)$/.test(item.type);
        const pullback = movableChair && tables.some(other => rotRectsOverlap(front, other.box));
        const isBooth = boothSeats.test(item.type);
        const lowTable = (other: Item) => (loungeSeats.test(item.type) && other.top - item.bottom <= .55 &&
          other.type === 'coffee_table') || (isBooth && diningTables.test(other.type));
        // A nearby coffee/booth table is intentional. Still require space to
        // reach the seat; full circulation is checked separately.
        const area = pullback ? approach(.6, -1) : front;
        const minimumApproach = approach(.3, 1);
        const blocker = ground.find(other => other.id !== item.id &&
          rotRectsOverlap(!pullback && lowTable(other) ? minimumApproach : area, other.box));
        const zone = rooms.find(room => pointInPolygon(point, room.polygon));
        if (blocker || (zone && !boxCorners(area).every(corner => pointInPolygon(corner, zone.polygon)))) {
          add('seat_clearance', 'warning', [item.id, ...(blocker ? [blocker.id] : [])],
            pullback ? 'Leave around 0.6 m behind the chair for pullback and check the surrounding walkway.' : 'Leave around 0.9 m clear in front of the seat.');
        }
      }
      if (rules.has('rug_alignment') && isRug(item.type)) {
        const nearby = ground.filter(other => seats.test(other.type) && Math.hypot(other.box.cx - item.box.cx, other.box.cz - item.box.cz) < 3);
        if (!nearby.some(other => rotRectsOverlap(item.box, { ...other.box, hw: other.box.hw + .35, hd: other.box.hd + .35 }))) {
          add('rug_alignment', 'warning', [item.id], 'Center the rug under or just in front of the seating group.');
        }
      }
    }

    if (rules.has('dining_seating')) {
      const tables = ground.filter(item => diningTables.test(item.type));
      const chairs = ground.filter(item => (diningSeats.test(item.type) || boothSeats.test(item.type)) && item.front);
      const groups = new Map<string, { id: string; side: string }[]>();
      for (const chair of chairs) {
        const table = tables.map(item => {
          const dx = chair.box.cx - item.box.cx, dz = chair.box.cz - item.box.cz;
          const cos = Math.cos(item.box.rotation), sin = Math.sin(item.box.rotation);
          const x = dx * cos + dz * sin, z = -dx * sin + dz * cos;
          const gap = Math.hypot(Math.max(0, Math.abs(x) - item.box.hw), Math.max(0, Math.abs(z) - item.box.hd));
          return { item, x, z, gap };
        }).filter(candidate => candidate.gap <= .85).sort((a, b) => a.gap - b.gap)[0];
        if (!table) continue;
        const dx = table.item.box.cx - chair.box.cx, dz = table.item.box.cz - chair.box.cz;
        const alignment = (chair.front!.x * dx + chair.front!.z * dz) / Math.hypot(dx, dz);
        if (alignment < .55) add('dining_seating', 'warning', [table.item.id, chair.id],
          boothSeats.test(chair.type) ? 'Turn the banquette toward its table with the backrest toward the wall.' :
            'Turn the chair toward the dining table and leave space to pull it back.');
        const side = Math.abs(table.x / table.item.box.hw) > Math.abs(table.z / table.item.box.hd)
          ? (table.x > 0 ? 'east' : 'west') : (table.z > 0 ? 'south' : 'north');
        const group = groups.get(table.item.id) ?? [];
        group.push({ id: chair.id, side });
        groups.set(table.item.id, group);
      }
      for (const [table, group] of groups) {
        if (group.length >= 3 && group.every(seat => seat.side === group[0].side))
          add('dining_seating', 'warning', [table, ...group.slice(0, 8).map(seat => seat.id)],
            'All nearby chairs are on one side. Review opposing seats, chair pullback and the path around the dining table.');
      }
    }

    if (rules.has('lounge_seating')) {
      const coffeeTables = ground.filter(item => item.type === 'coffee_table');
      for (const seat of ground) {
        if (!seat.front || !loungeSeats.test(seat.type)) continue;
        const zone = rooms.find(room => pointInPolygon(center(seat.box), room.polygon));
        if (!zone) continue;
        const nearby = coffeeTables.filter(table => pointInPolygon(center(table.box), zone.polygon))
          .map(table => ({ table, dx: table.box.cx - seat.box.cx, dz: table.box.cz - seat.box.cz }))
          .filter(({ dx, dz }) => Math.hypot(dx, dz) <= seat.box.hd + 1.35);
        // Do not guess which surface a seating group should face if there
        // is more than one nearby coffee table or the table is at the side.
        if (nearby.length !== 1) continue;
        const [{ table, dx, dz }] = nearby;
        if ((seat.front.x * dx + seat.front.z * dz) < -.65 * Math.hypot(dx, dz)) {
          add('lounge_seating', 'warning', [seat.id, table.id],
            'The nearby coffee table is behind the seating. Check the intended focal point; if this is its table, use face_toward.');
        }
      }
    }

    if (rules.has('collisions')) {
      const boxes = obstacles.map(item => ({ item, ...aabb(item.box) })).sort((a, b) => a.minX - b.minX);
      for (let i = 0; i < boxes.length && !truncated; i++) {
        const a = boxes[i];
        for (let j = i + 1; j < boxes.length && boxes[j].minX < a.maxX - EPSILON && !truncated; j++) {
          const b = boxes[j];
          if (Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ) > EPSILON && overlap(a.item, b.item) &&
            a.item.anchor !== b.item.id && b.item.anchor !== a.item.id && rotRectsOverlap(a.item.box, b.item.box)) {
            add('collisions', 'error', [a.item.id, b.item.id], 'Separate overlapping furniture or place one on a suitable surface.');
          }
        }
      }
    }

    for (const frame of frames) {
      const { opening } = frame;
      if (opening.type === 'door' && rules.has('door_swing')) {
        const blocker = obstacles.find(item => item.bottom < opening.sillHeight + opening.height &&
          item.top > opening.sillHeight && rotRectsOverlap(item.box, strip(frame, opening.width * 3, opening.width * 2, 0)) &&
          doorSwingOverlaps(frame, item));
        if (blocker) add('door_swing', 'error', [opening.id, blocker.id], 'Move the furniture outside the door swing.');
      }
      if (opening.type === 'window' && rules.has('window_blocking')) {
        const window = strip(frame, opening.width, .35, .175);
        const blocker = obstacles.find(item => item.type !== 'gaming_blind' && !isCurtain(item.type) && item.top > opening.sillHeight + EPSILON &&
          item.bottom < opening.sillHeight + opening.height && rotRectsOverlap(window, item.box));
        if (blocker) add('window_blocking', 'warning', [opening.id, blocker.id], 'Use lower furniture or move it away from the window.');
      }
      if ((opening.type === 'door' || opening.type === 'opening') && rules.has('walkway')) {
        const blocker = approachBlocker(frame, ground);
        if (opening.width < WALKWAY || blocker) add('walkway', 'warning', [opening.id, ...(blocker ? [blocker.id] : [])],
          'Provide a clear 0.8 m opening and approach.');
      }
    }

    const roomLabels: { id: string; box: RotRect }[] = [];
    for (const room of rooms) {
      const dimensions = zoneBounds(room);
      const wallInset = room.rect && (room.rect.wallType ?? 'solid') === 'solid' ? 2 * (room.rect.wallThickness ?? .15) : 0;
      const clearWidth = Math.max(0, Math.min(dimensions.width, dimensions.depth) - wallInset);
      if (rules.has('walkway') && clearWidth < WALKWAY) {
        add('walkway', 'warning', [room.id], `The estimated clear width is ${round(clearWidth)} m after wall thickness. Widen the zone to allow a 0.8 m route.`);
      }
      if (rules.has('bare_surfaces')) {
        const { floorMissing, wallsMissing } = unfinishedRoomSurfaces(document, room);
        const surfaces = [floorMissing ? 'floor' : '', wallsMissing ? 'walls' : ''].filter(Boolean);
        if (surfaces.length) add('bare_surfaces', 'warning', [room.id], 'Select a finish for the ' + surfaces.join(' and ') + '.');
      }
      if (rules.has('lighting') && (document.sceneConfig.lightsEnabled === false || !roomLights(fp, room).some(lightIsOn))) {
        add('lighting', 'warning', [room.id], 'Add an active light fixture to the room zone.');
      }
      if (rules.has('plan_readability')) {
        const width = room.name.trim().length * .12;
        const box = { cx: dimensions.x + dimensions.width / 2, cz: dimensions.z + dimensions.depth / 2, hw: width / 2, hd: .14, rotation: 0 };
        const obstacle = roomLabels.find(label => rotRectsOverlap(box, label.box));
        if (!width || width > dimensions.width || dimensions.depth < .28) {
          add('plan_readability', 'warning', [room.id], 'Use a short room label that fits inside the plan footprint.');
        } else if (obstacle) {
          add('plan_readability', 'warning', [room.id, obstacle.id], 'Review overlapping room labels in Clean view.');
        }
        if (width) roomLabels.push({ id: room.id, box });
      }
    }
  }
  return { revision: document.revision, issues, checked_rules: [...rules], truncated };
}
