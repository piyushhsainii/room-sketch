import type { EditorOpening, FloorPlanState } from '@/components/workspace/lib/constants';
import type { Operation } from './schemas';
import { McpToolError } from './errors';
import { entityId } from './entity-ids';
import { payloadHash } from './payload-hash';

type Point = { x: number; z: number };
export function defaultOpeningVariant(type: EditorOpening['type']) {
  return type === 'door' ? 'door-swing-single' : type === 'window' ? 'window-fixed' : 'opening-passage';
}
const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
const on = (a: Point, b: Point, p: Point) => Math.abs(cross(a, b, p)) < 1e-8 &&
  p.x >= Math.min(a.x, b.x) - 1e-8 && p.x <= Math.max(a.x, b.x) + 1e-8 &&
  p.z >= Math.min(a.z, b.z) - 1e-8 && p.z <= Math.max(a.z, b.z) + 1e-8;

export function segmentsIntersect(a: Point, b: Point, c: Point, d: Point) {
  return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0 ||
    on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b);
}

export function validatePolygon(points: Point[]) {
  if (points.length < 3 || points.length > 100 || points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.z)))
    throw new McpToolError('invalid_geometry', 'Use 3 to 100 finite polygon vertices.');
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if (Math.hypot(a.x - b.x, a.z - b.z) < .05) throw new McpToolError('invalid_geometry', 'Polygon edges must be at least 0.05 m long.');
    area += a.x * b.z - b.x * a.z;
    for (let j = i + 1; j < points.length; j++) {
      if (j === i + 1 || i === 0 && j === points.length - 1) continue;
      if (segmentsIntersect(a, b, points[j], points[(j + 1) % points.length]))
        throw new McpToolError('invalid_geometry', 'Polygon edges must not intersect.');
    }
  }
  if (Math.abs(area) < .02) throw new McpToolError('invalid_geometry', 'Polygon area must be at least 0.01 square metres.');
}

export function validatePolygonGeometry(fp: FloorPlanState) {
  const nodes = new Map(fp.lineNodes.map(node => [node.id, node]));
  for (const shape of fp.closedShapes) {
    const points = shape.nodeIds.map(id => nodes.get(id));
    if (points.some(point => !point)) throw new McpToolError('invalid_geometry', 'Polygon has a missing vertex.');
    validatePolygon(points as Point[]);
  }
  for (const opening of fp.openings.filter(item => item.segmentNodeIds)) {
    const pair = opening.segmentNodeIds!;
    const a = nodes.get(pair[0]), b = nodes.get(pair[1]);
    const length = a && b ? Math.hypot(b.x - a.x, b.z - a.z) : 0;
    const centre = (opening.segmentT ?? 0) * length;
    const edgeMatches = (segment: FloorPlanState['lineSegments'][number]) => segment.nodeIds.some((id, i) => id === pair[0] &&
      (segment.nodeIds[i + 1] ?? (segment.closed ? segment.nodeIds[0] : undefined)) === pair[1]) ||
      segment.nodeIds.some((id, i) => id === pair[1] && (segment.nodeIds[i + 1] ?? (segment.closed ? segment.nodeIds[0] : undefined)) === pair[0]);
    const wall = fp.lineSegments.find(segment => segment.id === opening.roomId && edgeMatches(segment)) ?? fp.lineSegments.find(edgeMatches);
    if (!wall) throw new McpToolError('invalid_geometry', 'Opening wall no longer exists.');
    const height = wall.height ?? fp.roomHeight;
    if (opening.width <= 0 || centre - opening.width / 2 < -.001 || centre + opening.width / 2 > length + .001 ||
        opening.sillHeight < 0 || opening.height + opening.sillHeight > height + .001)
      throw new McpToolError('invalid_geometry', 'Opening must fit within its host wall.', { wall_height: height, wall_length: length,
        next_steps: ['Resize the opening or use update_wall to raise the host wall before adding the gate.'] });
  }
}

export function editPolygon(fp: FloorPlanState, operation: Operation, resolve: (id: string) => string, issueId: (ref: string, existingId?: string) => string,
  finish?: Partial<Pick<EditorOpening, 'variant' | 'material' | 'glazing' | 'archRise'>>) {
  if (operation.op === 'remove_polygon_room') {
    const shape = fp.closedShapes.find(item => item.id === resolve(operation.id));
    if (!shape) throw new McpToolError('not_found', 'Polygon room not found.');
    if (operation.expected_hash && payloadHash(shape) !== operation.expected_hash)
      throw new McpToolError('entity_changed', 'Polygon changed. Read the saved shape again.');
    const edgeKey = (a: string, b: string) => [a, b].sort().join('/');
    const edges = (ids: string[]) => ids.map((id, i) => edgeKey(id, ids[(i + 1) % ids.length]));
    const own = new Set(edges(shape.nodeIds));
    const shared = new Set(fp.closedShapes.filter(item => item !== shape).flatMap(item => edges(item.nodeIds)));
    const removed = fp.lineSegments.filter(segment => segment.nodeIds.length === 2 &&
      own.has(edgeKey(segment.nodeIds[0], segment.nodeIds[1])) && !shared.has(edgeKey(segment.nodeIds[0], segment.nodeIds[1])));
    const removedEdges = new Set(removed.map(segment => edgeKey(segment.nodeIds[0], segment.nodeIds[1])));
    if (fp.openings.some(opening => opening.segmentNodeIds && removedEdges.has(edgeKey(opening.segmentNodeIds[0], opening.segmentNodeIds[1]))))
      throw new McpToolError('dependent_entities', 'Remove openings on unshared polygon walls first.');
    if (fp.lights.some(light => light.roomId === shape.id || light.segmentNodeIds &&
      removedEdges.has(edgeKey(light.segmentNodeIds[0], light.segmentNodeIds[1]))) || fp.wallDecor.some(item => item.roomId === shape.id))
      throw new McpToolError('dependent_entities', 'Remove polygon wall lights and decor first.');
    fp.closedShapes = fp.closedShapes.filter(item => item !== shape);
    fp.lineSegments = fp.lineSegments.filter(segment => !removed.includes(segment));
    return true;
  }
  if (operation.op === 'add_polygon_room') {
    validatePolygon(operation.vertices);
    if (operation.edge_refs && operation.edge_refs.length !== operation.vertices.length)
      throw new McpToolError('invalid_input', 'Supply one edge reference per polygon vertex.');
    const nodeIds = operation.vertices.map(point => {
      const existing = fp.lineNodes.find(node => Math.hypot(node.x - point.x, node.z - point.z) < .000001);
      if (existing) return existing.id;
      const node = { ...point, id: entityId() };
      fp.lineNodes.push(node);
      return node.id;
    });
    for (let i = 0; i < nodeIds.length; i++) {
      const a = nodeIds[i], b = nodeIds[(i + 1) % nodeIds.length];
      const shared = fp.lineSegments.find(segment => segment.nodeIds.some((id, index) => {
        const next = segment.nodeIds[index + 1] ?? (segment.closed ? segment.nodeIds[0] : undefined);
        return id === a && next === b || id === b && next === a;
      }));
      const ref = operation.edge_refs?.[i];
      if (!shared) fp.lineSegments.push({ id: ref ? issueId(ref) : entityId(), nodeIds: [a, b], thickness: operation.wall_thickness, closed: false, wallType: 'solid' });
      else if (ref) {
        if (shared.nodeIds.length !== 2 || shared.closed)
          throw new McpToolError('unsupported_variant', 'Use the existing wall ID and edge index on a shared multi-edge wall.');
        issueId(ref, shared.id);
      }
    }
    fp.closedShapes.push({ id: issueId(operation.ref), label: operation.label, nodeIds });
    return true;
  }
  if (operation.op === 'move_wall_node') {
    const node = fp.lineNodes.find(item => item.id === resolve(operation.id));
    if (!node) throw new McpToolError('not_found', 'Wall vertex not found.');
    const affected = fp.closedShapes.filter(shape => shape.nodeIds.includes(node.id)).map(shape => shape.id).sort();
    if (JSON.stringify(affected) !== JSON.stringify(operation.affected_room_ids.map(resolve).sort()))
      throw new McpToolError('dependent_entities', 'Include every polygon sharing this vertex in affected_room_ids.', { affected_room_ids: affected });
    node.x = operation.x; node.z = operation.z;
    return true;
  }
  if (operation.op === 'add_wall_opening') {
    const segment = fp.lineSegments.find(item => item.id === resolve(operation.wall_id));
    const a = segment && fp.lineNodes.find(node => node.id === segment.nodeIds[operation.edge_index]);
    const nextId = segment?.nodeIds[operation.edge_index + 1] ?? (segment?.closed ? segment.nodeIds[0] : undefined);
    const b = fp.lineNodes.find(node => node.id === nextId);
    if (!segment || !a || !b) throw new McpToolError('not_found', 'Wall edge not found.');
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    fp.openings.push({ id: issueId(operation.ref), roomId: segment.id, wall: 'north', type: operation.type,
      variant: defaultOpeningVariant(operation.type), swingDirection: 'inward', ...finish,
      position: operation.position, segmentT: operation.position / length, segmentNodeIds: [a.id, b.id],
      width: operation.width, height: operation.height, sillHeight: operation.sill_height });
    return true;
  }
  return false;
}
