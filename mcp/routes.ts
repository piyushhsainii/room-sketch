import type { FloorPlanState } from '@/components/workspace/lib/constants';
import { furniture, pointInPolygon, zones } from './scene-inspection';
import { solidWallSegments } from '@/components/workspace/lib/physical-walls';
import { isWalkableTimberlineLayer } from '@/components/workspace/lib/timberline';
import { isRug } from '@/components/workspace/lib/gaming-catalog';
import { McpToolError } from './errors';

type Point = { x: number; z: number };

function distance(point: Point, a: Point, b: Point) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(point.x - a.x - t * dx, point.z - a.z - t * dz);
}

function wallDistance(p: Point, wall: ReturnType<typeof solidWallSegments>[number]) {
  const dx = wall.b.x - wall.a.x, dz = wall.b.z - wall.a.z, length = Math.hypot(dx, dz);
  const along = ((p.x - wall.a.x) * dx + (p.z - wall.a.z) * dz) / length;
  const across = Math.abs((p.x - wall.a.x) * dz - (p.z - wall.a.z) * dx) / length;
  return Math.hypot(Math.max(0, -along, along - length), Math.max(0, across - wall.thickness / 2));
}

export function checkRoute(fp: FloorPlanState, from: Point, to: Point, clearance = .8) {
  if (!Number.isFinite(clearance) || clearance < .4 || clearance > 2 || ![from.x, from.z, to.x, to.z].every(Number.isFinite))
    throw new McpToolError('invalid_input', 'Use finite route coordinates and a clearance between 0.4 and 2 metres.');
  const rooms = zones(fp);
  if (!rooms.length) throw new McpToolError('invalid_geometry', 'Route analysis requires a room.');
  const points = rooms.flatMap(room => room.polygon);
  const minX = Math.min(...points.map(p => p.x)), maxX = Math.max(...points.map(p => p.x));
  const minZ = Math.min(...points.map(p => p.z)), maxZ = Math.max(...points.map(p => p.z));
  const step = Math.min(.2, clearance / 4), radius = clearance / 2;
  const width = Math.ceil((maxX - minX) / step) + 1, depth = Math.ceil((maxZ - minZ) / step) + 1;
  if (width * depth > 100_000) throw new McpToolError('analysis_limit', 'Route grid exceeds 100,000 cells. Analyze a smaller floor.');
  const obstacles = furniture(fp).filter(item => !isRug(item.type) &&
    !isWalkableTimberlineLayer(item.type, item.bottom, item.top) && item.bottom < 2 && item.top > .05);
  const stairs = fp.stairs.map(stair => ({ cx: stair.x + stair.width / 2, cz: stair.z + stair.depth / 2,
    hw: stair.width / 2, hd: stair.depth / 2, rotation: -stair.rotation }));
  const boxes = [...obstacles.map(item => item.box), ...stairs];
  const walls = solidWallSegments(fp);
  if (width * depth * (walls.length + boxes.length) > 15_000_000)
    throw new McpToolError('analysis_limit', 'Route analysis exceeds its geometry budget. Simplify the floor.');
  const available = (p: Point) => {
    if (!rooms.some(room => pointInPolygon(p, room.polygon))) return false;
    if (walls.some(wall => wallDistance(p, wall) < radius - .001)) return false;
    return !boxes.some(box => {
      const dx = p.x - box.cx, dz = p.z - box.cz;
      const x = dx * Math.cos(box.rotation) + dz * Math.sin(box.rotation);
      const z = -dx * Math.sin(box.rotation) + dz * Math.cos(box.rotation);
      return Math.hypot(Math.max(0, Math.abs(x) - box.hw), Math.max(0, Math.abs(z) - box.hd)) < radius;
    });
  };
  if (!available(from) || !available(to)) return { connected: false, reason: 'endpoint_blocked', clearance, resolution: step, path: [] };
  if (Math.hypot(from.x - to.x, from.z - to.z) < 1e-8) return { connected: true, reason: 'route_found', clearance,
    resolution: step, method: 'exact_point_clearance', distance_m: 0, path: [from] };
  const coordinate = (index: number) => ({ x: minX + index % width * step, z: minZ + Math.floor(index / width) * step });
  const indexFor = (p: Point) => Math.round((p.z - minZ) / step) * width + Math.round((p.x - minX) / step);
  const start = indexFor(from), end = indexFor(to);
  if (start < 0 || end < 0 || start >= width * depth || end >= width * depth ||
      !available(coordinate(start)) || !available(coordinate(end))) {
    return { connected: false, reason: 'endpoint_below_grid_resolution', clearance, resolution: step, path: [] };
  }
  const visited = new Int32Array(width * depth).fill(-1);
  const queue = [start]; visited[start] = start;
  const passable = new Int8Array(width * depth);
  const canEnter = (index: number) => {
    if (!passable[index]) passable[index] = available(coordinate(index)) ? 1 : -1;
    return passable[index] === 1;
  };
  for (let head = 0; head < queue.length && visited[end] === -1; head++) {
    const current = queue[head], x = current % width, z = Math.floor(current / width);
    for (const [nx, nz] of [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]]) {
      if (nx < 0 || nx >= width || nz < 0 || nz >= depth) continue;
      const next = nz * width + nx;
      if (visited[next] !== -1 || !canEnter(next)) continue;
      const a = coordinate(current), b = coordinate(next);
      if (!available({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 })) continue;
      visited[next] = current; queue.push(next);
    }
  }
  const connected = visited[end] !== -1;
  const path: Point[] = [];
  if (connected) {
    let current = end;
    while (current !== start) { path.push(coordinate(current)); current = visited[current]; }
    path.push(coordinate(start)); path.reverse();
  }
  return { connected, reason: connected ? 'route_found' : 'no_clear_route', clearance, resolution: step,
    method: 'sampled_clearance_grid', distance_m: connected ? (path.length - 1) * step : null,
    path: path.filter((_, i) => i % Math.max(1, Math.ceil(path.length / 200)) === 0 || i === path.length - 1) };
}
