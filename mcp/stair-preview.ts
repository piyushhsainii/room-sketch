import type { PlacedStairs } from '@/components/workspace/lib/stairs-constants';
import { rotateOutdoorOffset } from '@/components/workspace/lib/outdoor-anchors';

type Point = { x: number; z: number };
type Tread = { outline: Point[]; bottom: number; top: number };

// World coordinates shared by SVG plans and projected 3D previews.
export function stairPreview(s: PlacedStairs, roomHeight: number) {
  const { width: w, depth: d } = s;
  const h = s.rise ?? roomHeight;
  const world = (x: number, z: number) => {
    const p = rotateOutdoorOffset(x, z, s.rotation);
    return { x: s.x + w / 2 + p.x, z: s.z + d / 2 + p.z };
  };
  const treads: Tread[] = [];
  const route: Point[] = [];
  const rect = (x: number, z: number, width: number, depth: number, bottom: number, top: number) => {
    const a = width / 2, b = depth / 2;
    treads.push({ bottom, top, outline: [world(x-a,z-b), world(x+a,z-b), world(x+a,z+b), world(x-a,z+b)] });
  };
  const count = (n: number, max = 48) => Math.min(max, Math.max(3, Math.round(n)));
  if (s.type === 'stairs-spiral') {
    const n = count(s.steps ?? Math.max(12, h / .16)), turn = Math.PI / 6.5;
    const r = Math.max(.1, w / 2 - .07);
    const polar = (radius: number, a: number) => world(radius * Math.cos(a), radius * Math.sin(a));
    for (let i = 0; i < n; i++) {
      const a = i * turn, start = a - turn / 2, end = a + turn / 2;
      treads.push({ bottom: h*i/n, top: h*(i+1)/n, outline: [
        polar(.08, start), polar(r, start), polar(r, a), polar(r, end), polar(.08, end),
      ] });
      if (i >= n - 12) route.push(polar(r * .65, a));
    }
  } else if (s.type === 'stairs-u' || s.type === 'stairs-l') {
    const u = s.type === 'stairs-u';
    const width = u ? (w - .2) / 2 : Math.min(w/2, d/2, Math.max(.6, s.flightWidth ?? Math.min(w,d)*.42));
    const landing = u ? d/4 : width, run = d - landing;
    const x = -w/2 + width/2 + (u ? .05 : 0), z = d/2 - landing/2;
    const first = count(s.steps1 ?? h/.36, 24), second = count(s.steps2 ?? h/.36, 24);
    for (let i = 0; i < first; i++)
      rect(x, -d/2 + run*(i+.5)/first, width, run/first, h*i/(2*first), h*(i+1)/(2*first));
    rect(u ? 0 : x, z, u ? w : width, landing, h/2 - h/(2*first), h/2);
    route.push(world(x,-d/2), world(x,z));
    if (u) route.push(world(-x,z), world(-x,-d/2));
    else route.push(world(w/2,z));
    for (let i = 0; i < second; i++) {
      const bottom = h/2 + h*i/(2*second), top = h/2 + h*(i+1)/(2*second);
      if (u) rect(-x, d/2 - landing - run*(i+.5)/second, width, run/second, bottom, top);
      else rect(-w/2 + width + (w-width)*(i+.5)/second, z, (w-width)/second, width, bottom, top);
    }
  } else if (s.type === 'stairs-ramp') {
    rect(0, 0, w, d, 0, h);
    route.push(world(0,-d/2), world(0,d/2));
  } else if (s.type === 'elevator') {
    rect(0, 0, w, d, 0, h);
  } else {
    const n = count(s.steps ?? Math.ceil(h/.185));
    for (let i = 0; i < n; i++) rect(0, -d/2 + d*(i+.5)/n, w, d/n, h*i/n, h*(i+1)/n);
    route.push(world(0,-d/2), world(0,d/2));
  }
  return { treads, route };
}
