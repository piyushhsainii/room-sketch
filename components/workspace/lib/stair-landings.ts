import type { PlacedStairs } from './stairs-constants'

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
