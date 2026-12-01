import type { Floor } from '@/components/workspace/lib/floor-data';
import type { PlacedStairs } from '@/components/workspace/lib/stairs-constants';
import { stairCutoutFootprint } from '@/components/workspace/lib/stairs-constants';
import { zones, pointInPolygon } from './scene-inspection';
import { McpToolError } from './errors';
import { checkRoute } from './routes';
import { solidWallSegments } from '@/components/workspace/lib/physical-walls';
import { furnitureIntersectsWallSegment } from '@/components/workspace/lib/collision';

/** Match the actual mesh's flight endpoints and THREE's positive-Y rotation. */
export function stairLandings(s: PlacedStairs, setback = .2) {
  const w = s.width, d = s.depth, turn = s.rotation, fw = s.flightWidth ?? Math.max(.6, Math.min(Math.min(w * .42, d * .42), Math.min(w, d) * .5));
  let entry = { x: 0, z: -d / 2 - setback }, exit = { x: 0, z: d / 2 + setback };
  if (s.type === 'stairs-l') { entry.x = -w / 2 + fw / 2; exit = { x: w / 2 + setback, z: d / 2 - fw / 2 }; }
  if (s.type === 'stairs-u') { entry.x = -w / 2 + (w - .2) / 4 + .05; exit = { x: -entry.x, z: entry.z }; }
  if (s.type === 'stairs-spiral') {
    const radius = w / 2 + .15, a = ((s.steps ?? Math.max(12, Math.round((s.rise ?? 2.7) / .16))) - 1) * Math.PI / 6.5;
    entry = { x: radius, z: 0 }; exit = { x: Math.cos(a) * radius, z: Math.sin(a) * radius };
  }
  if (s.type === 'elevator') exit = { ...entry };
  const world = (p: { x: number; z: number }) => ({ x: s.x + w / 2 + p.x * Math.cos(turn) + p.z * Math.sin(turn),
    z: s.z + d / 2 - p.x * Math.sin(turn) + p.z * Math.cos(turn) });
  return { entry: world(entry), exit: world(exit) };
}

export function inspectStairAccess(stair: PlacedStairs, source: Floor, destination: Floor, clearance = .8) {
  const landings = stairLandings(stair, clearance / 2 + .01)
  const findings: { code: string; floor_id: string; entity_ids: string[]; message: string; evidence: unknown }[] = [];
  for (const [kind, floor, center] of [['approach', source, landings.entry], ['arrival', destination, landings.exit]] as const) {
    const fp = { ...floor.state, stairs: [...floor.state.stairs.filter(s => s.id !== stair.id), stair] };
    const radius = clearance / 2, polygon = [
      { x: center.x - radius, z: center.z - radius }, { x: center.x + radius, z: center.z - radius },
      { x: center.x + radius, z: center.z + radius }, { x: center.x - radius, z: center.z + radius },
    ];
    let free = false, reason = 'landing_outside_floor';
    if (polygon.every(p => zones(fp).some(zone => pointInPolygon(p, zone.polygon)))) {
      try { const route = checkRoute(fp, center, center, clearance); free = route.connected; reason = route.reason; }
      catch (error) { reason = error instanceof McpToolError ? error.code : 'analysis_failed'; }
    }
    if (!free) findings.push({ code: 'stair_' + kind + '_blocked', floor_id: floor.id, entity_ids: [stair.id],
      message: `Stair ${kind} needs a clear ${clearance} m landing connected to its room.`, evidence: { center, polygon, clearance, reason } });
  }
  const box = { cx: stair.x + stair.width / 2, cz: stair.z + stair.depth / 2, hw: stair.width / 2, hd: stair.depth / 2, rotation: -stair.rotation };
  for (const floor of [source, destination]) {
    const hit = solidWallSegments(floor.state).find(w => furnitureIntersectsWallSegment(box, w.a.x, w.a.z, w.b.x, w.b.z, w.thickness));
    if (hit) findings.push({ code: 'stair_wall_intersection', floor_id: floor.id, entity_ids: [stair.id, ...hit.owners],
      message: 'A solid wall crosses the stair flight or destination opening.', evidence: { wall: hit.id, a: hit.a, b: hit.b } });
  }
  if (stair.openingMode === 'none' || stair.autoCutout === false) findings.push({ code: 'stair_cutout_unverified', floor_id: destination.id,
    entity_ids: [stair.id], message: 'The stair destination needs a verified slab opening.', evidence: { openingMode: stair.openingMode, autoCutout: stair.autoCutout } });
  return { entry: landings.entry, exit: landings.exit, clearance, findings };
}

export function validateStair(s: PlacedStairs, source: Floor, destination: Floor | undefined) {
  const fail = (message: string): never => { throw new McpToolError('invalid_geometry', message, {
    stair_id: s.id, source_floor_id: source.id, destination_floor_id: destination?.id,
    footprint: { x: s.x, z: s.z, width: s.width, depth: s.depth, rotation_degrees: s.rotation * 180 / Math.PI },
    landings: stairLandings(s), rise_m: destination ? destination.elevation - source.elevation : null,
    next_steps: ['Inspect the supplied landing coordinates and footprint. Keep clear approach and arrival areas, then preview the revised stair.'],
  }); };
  if (!destination || destination.elevation <= source.elevation) fail('The stair destination must be a higher floor in this project.');
  const rise = destination!.elevation - source.elevation;
  s.rise = rise; s.fromLevel = source.id; s.toLevel = destination!.id;
  const steps = s.steps ?? Math.max(3, Math.ceil(rise / .185));
  const flight = (count: number, height: number, run: number) => {
    if (height / count > .20 || height / count < .10 || run / count < .22)
      fail('The run and step count must allow 0.10–0.20 m risers and at least 0.22 m of tread depth.');
  };
  if (s.type === 'stairs-straight') { s.steps = steps; flight(steps, rise, s.depth); }
  if (s.type === 'stairs-l' || s.type === 'stairs-u') {
    const a = s.steps1 ?? Math.max(3, Math.round(rise / 2 / .18)), b = s.steps2 ?? a;
    if (s.type === 'stairs-l') {
      const fw = s.flightWidth ?? Math.max(.6, Math.min(Math.min(s.width * .42, s.depth * .42), Math.min(s.width, s.depth) * .5));
      if (fw < .6 || fw > Math.min(s.width, s.depth) / 2) fail('L-shaped stairs require room for two flights and a landing. Increase the footprint.');
      flight(a, rise / 2, s.depth - fw); flight(b, rise / 2, s.width - fw);
    } else {
      if ((s.width - .2) / 2 < .6) fail('U-shaped stairs require two flights of at least 0.6 m. Increase width.');
      flight(a, rise / 2, s.depth * .75); flight(b, rise / 2, s.depth * .75);
    }
    s.steps1 = a; s.steps2 = b;
  }
  if (s.type === 'stairs-spiral') {
    if (Math.abs(s.depth - s.width) > .001 || s.width < 1.4) fail('Spiral stairs use their diameter for both width and depth, at least 1.4 m.');
    s.steps ??= Math.max(12, Math.round(rise / .16));
    if (rise / s.steps > .20 || rise / s.steps < .10) fail('Spiral step count must allow 0.10–0.20 m risers.');
  }
  const { entry, exit } = stairLandings(s), cutout = stairCutoutFootprint(s);
  const lower = zones(source.state), upper = zones(destination!.state);
  const inside = (p: { x: number; z: number }, rooms: typeof lower) => rooms.some(room => pointInPolygon(p, room.polygon));
  if (![entry, ...cutout].every(p => inside(p, lower)) || !inside(exit, upper) || !cutout.every(p => inside(p, upper)))
    fail('Keep the flight and approach inside the source floor and the opening and arrival inside the destination floor.');
}
