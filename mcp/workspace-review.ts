import type { Floor } from '@/components/workspace/lib/floor-data';
import { positionedOutdoorObjects, rotateOutdoorOffset } from '@/components/workspace/lib/outdoor-anchors';
import { OUTDOOR_FLAT_TYPES, outdoorFootprint, OUTDOOR_OBJECT_LABELS } from '@/components/workspace/lib/outdoor-constants';
import { getStairConnections } from '@/components/workspace/lib/stair-connections';
import { FURNITURE_MODELS } from '@/components/workspace/mesh/furniture-model-registry';
import { entityId } from './entity-ids';
import type { DesignDocument } from './document';
import { McpToolError } from './errors';
import { checkLayout, zones } from './scene-inspection';
import type { Operation } from './schemas';
import { reviewArchitecture, repairArchitecture } from '@/components/workspace/lib/architecture-review';
import { inspectStairAccess } from './stairs';
import { inspectCirculation } from './circulation';
import { reviewRoomProportions } from './room-proportions';
import { referencePlanSchema, reviewReferenceScale } from './reference-plan';

type Bounds = { left: number; right: number; top: number; bottom: number };
type Point = { x: number; z: number };
type Layout = ReturnType<typeof checkLayout>;
type Finding = {
  code: string;
  severity: 'blocking' | 'review';
  floor_id: string;
  entity_ids: string[];
  message: string;
  suggestion: string;
  overlap_m2?: number;
  evidence?: unknown;
  repair?: Operation;
};

const MIN_EDGE = .005;

function clip(points: Point[], axis: keyof Point, edge: number, sign: number): Point[] {
  return points.flatMap((end, index) => {
    const start = points[(index + points.length - 1) % points.length];
    const a = (start[axis] - edge) * sign, b = (end[axis] - edge) * sign;
    const intersection = () => {
      const t = a / (a - b);
      return { x: start.x + t * (end.x - start.x), z: start.z + t * (end.z - start.z), [axis]: edge };
    };
    if (b >= 0) return a < 0 ? [intersection(), end] : [end];
    return a >= 0 ? [intersection()] : [];
  });
}

function subtract(source: Bounds, room: Bounds): Bounds[] {
  const left = Math.max(source.left, room.left), right = Math.min(source.right, room.right);
  const top = Math.max(source.top, room.top), bottom = Math.min(source.bottom, room.bottom);
  if (right - left <= 1e-8 || bottom - top <= 1e-8) return [source];
  return [
    { ...source, right: left }, { ...source, left: right },
    { left, right, top: source.top, bottom: top }, { left, right, top: bottom, bottom: source.bottom },
  ].filter(piece => piece.right - piece.left > MIN_EDGE && piece.bottom - piece.top > MIN_EDGE);
}

function surfaceReview(floor: Floor, surfaceId?: string) {
  const fp = floor.state;
  const rooms = zones(fp).filter(room => room.rect?.wallType !== 'open' && room.rect?.wallType !== 'railing')
    .map(room => ({ room, left: Math.min(...room.polygon.map(p => p.x)), right: Math.max(...room.polygon.map(p => p.x)),
      top: Math.min(...room.polygon.map(p => p.z)), bottom: Math.max(...room.polygon.map(p => p.z)) }));
  return positionedOutdoorObjects(fp).flatMap(object => {
    if (!OUTDOOR_FLAT_TYPES.has(object.type) || (surfaceId && object.id !== surfaceId)) return [];
    const { w, d } = outdoorFootprint(object);
    const hw = w * object.scale / 2, hd = d * object.scale / 2;
    const c = Math.cos(object.rotation), s = Math.sin(object.rotation);
    const halfX = Math.abs(c) * hw + Math.abs(s) * hd, halfZ = Math.abs(s) * hw + Math.abs(c) * hd;
    const hits = rooms.flatMap(({ room, left, right, top, bottom }) => {
      if (left >= object.x + halfX || right <= object.x - halfX || top >= object.z + halfZ || bottom <= object.z - halfZ) return [];
      const points = room.polygon.map(p => {
        const x = p.x - object.x, z = p.z - object.z;
        return rotateOutdoorOffset(x, z, -object.rotation);
      });
      const clipped = clip(clip(clip(clip(points, 'x', -hw, 1), 'x', hw, -1), 'z', -hd, 1), 'z', hd, -1);
      const area = Math.abs(clipped.reduce((total, point, i) => {
        const next = clipped[(i + 1) % clipped.length];
        return total + point.x * next.z - next.x * point.z;
      }, 0)) / 2;
      return area >= .02 ? [{ room, area }] : [];
    });
    if (!hits.length) return [];
    const turned = Math.abs(s) > .5;
    const result = { object, hits, turned, pieces: undefined as Bounds[] | undefined };
    if ((object.type !== 'landscape_tile' && object.type !== 'sidewalk') || object.anchor ||
      fp.outdoorObjects.some(other => other.anchor?.targetId === object.id) ||
      Math.abs(Math.sin(2 * object.rotation)) >= 1e-8 || hits.some(hit => !hit.room.rect)) return [result];
    const extentX = turned ? hd : hw, extentZ = turned ? hw : hd;
    let pieces = [{ left: object.x - extentX, right: object.x + extentX, top: object.z - extentZ, bottom: object.z + extentZ }];
    for (const { room } of hits) {
      const rect = room.rect!;
      pieces = pieces.flatMap(piece => subtract(piece, { left: rect.x, right: rect.x + rect.width, top: rect.z, bottom: rect.z + rect.depth }));
      if (!pieces.length || pieces.length > 24) return [result];
    }
    return [{ ...result, pieces }];
  });
}

export function repairWorkspaceSurface(floor: Floor, surfaceId: string): string {
  const repair = surfaceReview(floor, surfaceId)[0];
  if (!repair?.pieces) throw new McpToolError('repair_unavailable', 'This surface cannot be safely split. Resize or move it manually.');
  return splitSurface(floor, repair.object.id, repair.pieces, repair.turned);
}

function splitSurface(floor: Floor, surfaceId: string, pieces: Bounds[], turned: boolean): string {
  const fp = floor.state;
  const index = fp.outdoorObjects.findIndex(object => object.id === surfaceId);
  const source = fp.outdoorObjects[index];
  const replacements = pieces.sort((a, b) =>
    (b.right - b.left) * (b.bottom - b.top) - (a.right - a.left) * (a.bottom - a.top))
    .map(({ left, right, top, bottom }, i) => ({
      ...source, id: i === 0 ? source.id : entityId(), x: (left + right) / 2, z: (top + bottom) / 2,
      width: (turned ? bottom - top : right - left) / source.scale,
      depth: (turned ? right - left : bottom - top) / source.scale,
    }));
  fp.outdoorObjects.splice(index, 1, ...replacements);
  return 'Trimmed ' + OUTDOOR_OBJECT_LABELS[source.type] + ' to ' + replacements.length + ' exterior surface(s).';
}

export function autoRepairWorkspace(document: DesignDocument) {
  const changes: string[] = [];
  const architecture = repairArchitecture(document.projectFloorPlan);
  document.projectFloorPlan = architecture.plan;
  changes.push(...architecture.repaired.map(code => 'Repaired ' + code.replaceAll('_', ' ') + '.'));
  for (const floor of document.projectFloorPlan.floors) {
    const fp = floor.state;
    let entityCount = fp.rooms.length + fp.closedShapes.length + fp.lineSegments.length + fp.furniture.length +
      fp.openings.length + fp.lights.length + fp.outdoorObjects.length + fp.wallDecor.length + fp.stairs.length;
    for (const { object, pieces, turned } of surfaceReview(floor)) {
      if (!pieces || entityCount + pieces.length - 1 > 2000) continue;
      entityCount += pieces.length - 1;
      changes.push(splitSurface(floor, object.id, pieces, turned));
      if (changes.length === 24) return changes;
    }
  }
  return changes;
}

export function reviewWorkspace(document: DesignDocument, options: { floor?: string; layout?: Layout; cursor?: number; limit?: number } = {}) {
  const floors = document.projectFloorPlan.floors.filter(floor => !options.floor || floor.id === options.floor);
  if (!floors.length) throw new McpToolError('not_found', 'Floor not found.');
  const layout = options.layout ?? checkLayout(document, { floor: options.floor, rules: [
    'collisions', 'door_swing', 'window_blocking', 'walkway', 'seat_clearance', 'out_of_bounds',
    'lighting', 'floating', 'wall_intersection', 'rug_alignment', 'plan_readability', 'bare_surfaces', 'dining_seating', 'lounge_seating',
  ] });
  const findings: Finding[] = [];
  let omitted = 0;
  let blocking = 0;
  let findingCount = 0;
  const offset = Math.max(0, options.cursor ?? 0), limit = Math.max(1, Math.min(100, options.limit ?? 48));
  const add = (finding: Finding) => {
    if (finding.severity === 'blocking') blocking++;
    if (findingCount++ >= offset && findings.length < limit) findings.push(finding);
    else omitted++;
  };
  const connections = getStairConnections(document.projectFloorPlan.floors);
  const reference = referencePlanSchema.safeParse(document.projectFloorPlan.referencePlan?.manifest);
  if (reference.success) {
    const plan = reference.data;
    if (plan.scale.status !== 'measured') add({ code: 'reference_scale_uncertain', severity: 'review', floor_id: floors[0].id,
      entity_ids: [], message: `Reference scale is ${plan.scale.status}: ${plan.scale.explanation}`,
      suggestion: 'Confirm a reference measurement and original units. Until then use one global scale per image, preserve adjacency/aspect ratios, and report dimensions as inferred.' });
    for (const finding of reviewReferenceScale(plan).findings) {
      const feature = plan.features.find(f => f.id === finding.feature_id);
      if (options.floor && feature && feature.floor_id !== options.floor) continue;
      add({ code: 'reference_scale_mismatch', severity: 'review', floor_id: feature?.floor_id ?? floors[0].id,
        entity_ids: feature?.entity_id ? [feature.entity_id] : [], message: finding.reason,
        suggestion: 'Review scale.measurements, source units and corresponding outline points. Preserve explicit dimensions; resolve conflicts before claiming a reference match.', evidence: finding });
    }
  }
  const circulation = inspectCirculation(document);
  for (const route of circulation.routes.filter(r => !r.connected && (!options.floor || r.floor_id === options.floor)))
    add({ code: 'room_route_blocked', severity: 'blocking', floor_id: route.floor_id, entity_ids: [route.room_id],
      message: 'No clear route from an entrance or stair arrival to this space.',
      suggestion: 'Check effective wall openings, doorway approaches, furniture and stair direction.', evidence: route });
  for (const connection of connections) for (const finding of inspectStairAccess(connection.stair, connection.source, connection.destination).findings) {
    if (options.floor && finding.floor_id !== options.floor) continue;
    add({ ...finding, severity: 'blocking', suggestion: 'Correct stair direction, clear landing areas, walls and the route to the room entrance.' });
  }
  for (const finding of reviewArchitecture(document.projectFloorPlan)) {
    if (options.floor && finding.floorId !== options.floor) continue;
    const patch = finding.openingPatch;
    const repair: Operation | undefined = patch ? { op: 'update_opening', floor_id: finding.floorId, id: finding.entityId,
      ...(patch.isOpen !== undefined && { is_open: patch.isOpen }), ...(patch.openAmount !== undefined && { open_amount: patch.openAmount }) } :
      finding.revealRoof ? { op: 'set_roof', floor_id: finding.floorId, roof: { ...document.projectFloorPlan.roof, visible: true } } : undefined;
    add({ code: finding.code, floor_id: finding.floorId, entity_ids: [finding.entityId], severity: finding.blocking ? 'blocking' : 'review',
      message: finding.message, suggestion: repair ? 'Preview and apply the safe repair.' : 'Connect this room or correct its host floor in the editor.', ...(repair && { repair }) });
  }
  const ground = Math.min(...document.projectFloorPlan.floors.map(floor => floor.elevation));
  const reachable = new Set(document.projectFloorPlan.floors.filter(floor => floor.elevation === ground).map(floor => floor.id));
  for (const connection of [...connections].sort((a, b) => a.source.elevation - b.source.elevation)) {
    if (reachable.has(connection.source.id)) reachable.add(connection.destination.id);
  }
  for (const floor of floors) {
    for (const finding of reviewRoomProportions(floor)) add(finding);
    const fp = floor.state;
    if (!reachable.has(floor.id) && zones(fp).length) {
      add({ code: 'missing_floor_connection', severity: 'blocking', floor_id: floor.id, entity_ids: [],
        message: floor.label + ' has rooms but no stair route from the lowest level.',
        suggestion: 'Use add_stair to connect the levels. Confirm the destination cutout, landing and clear approach in the editor.' });
    }
    for (const { object, hits, pieces } of surfaceReview(floor)) {
      for (const { room, area } of hits) {
        add({ code: 'outdoor_surface_in_room', severity: 'blocking', floor_id: floor.id, entity_ids: [object.id, room.id],
          message: OUTDOOR_OBJECT_LABELS[object.type] + ' overlaps ' + room.name + '.',
          overlap_m2: Math.round(area * 100) / 100,
          suggestion: pieces ? 'Run the suggested repair in preview to keep the exterior portions.' : 'Resize or move the surface outside the room and check attached objects.',
          ...(pieces && { repair: { op: 'repair_outdoor_surface', floor_id: floor.id, id: object.id } }) });
      }
    }
    for (const item of fp.furniture) {
      if (!/^sofa(?:_|$)/.test(item.type)) continue;
      const height = FURNITURE_MODELS[item.type]?.defaultTargetHeight;
      if (height === undefined || item.targetHeight === undefined || item.targetHeight * (item.scale ?? 1) >= .55) continue;
      add({ code: 'compressed_sofa', severity: 'review', floor_id: floor.id, entity_ids: [item.id],
        message: 'The saved height applies to the entire sofa, including the back and arms.',
        suggestion: 'Use the intended overall height. Review furniture-mounted lights before resizing.',
        repair: { op: 'move_furniture', floor_id: floor.id, id: item.id, height } });
    }
  }
  for (const issue of layout.issues) {
    add({ code: issue.rule, severity: issue.severity === 'error' ? 'blocking' : 'review', floor_id: issue.floor_id,
      entity_ids: issue.entity_ids, message: issue.rule.replaceAll('_', ' ') + ' needs attention.', suggestion: issue.fix_hint });
  }
  return { revision: document.revision, evidence: 'scene_data' as const, circulation, status: blocking ? 'blocked' : (findings.length || layout.truncated) ? 'needs_review' : 'passed',
    blocking, findings, omitted, finding_count: findingCount, next_cursor: offset + findings.length < findingCount ? offset + findings.length : null,
    analysis_truncated: layout.truncated, truncated: omitted > 0 || layout.truncated };
}
