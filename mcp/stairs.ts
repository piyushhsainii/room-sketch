import type { Floor } from '@/components/workspace/lib/floor-data';
import type { PlacedStairs } from '@/components/workspace/lib/stairs-constants';
import { stairCutoutFootprint } from '@/components/workspace/lib/stairs-constants';
import { zones, pointInPolygon } from './scene-inspection';
import { McpToolError } from './errors';

/** Match the actual mesh's flight endpoints and THREE's positive-Y rotation. */
export function stairLandings(s: PlacedStairs) {
  const w = s.width, d = s.depth, turn = s.rotation, fw = s.flightWidth ?? Math.max(.6, Math.min(Math.min(w * .42, d * .42), Math.min(w, d) * .5));
  let entry = { x: 0, z: -d / 2 - .2 }, exit = { x: 0, z: d / 2 + .2 };
  if (s.type === 'stairs-l') { entry.x = -w / 2 + fw / 2; exit = { x: w / 2 + .2, z: d / 2 - fw / 2 }; }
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

export function validateStair(s: PlacedStairs, source: Floor, destination: Floor | undefined) {
  const fail = (message: string): never => { throw new McpToolError('invalid_geometry', message); };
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
