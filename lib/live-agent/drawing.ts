import type { FloorPlanState } from '@/components/workspace/lib/constants';

export type Point = { x: number; z: number };
export const layers = ['rooms','lineSegments','openings','stairs','outdoorObjects','furniture','wallDecor','lights','annotations'] as const;
type Layer = typeof layers[number];
export type Stroke = { id: string; layer: Layer; points: Point[]; signature: string; label: string };

export function drawingSteps(fp: FloorPlanState, order: string[] = []) {
  const nodes = new Map(fp.lineNodes.map(n => [n.id, n]));
  const rooms = new Map(fp.rooms.map(r => [r.id, r]));
  const steps: Stroke[] = [];
  for (const layer of layers) for (const item of fp[layer] ?? []) {
    let points: Point[] = [];
    if ('nodeIds' in item) {
      points = item.nodeIds.flatMap(id => nodes.get(id) ?? []);
    } else if ('x' in item && typeof item.x === 'number' && typeof item.z === 'number') {
      const { x, z } = item;
      if ('depth' in item && 'width' in item && item.width != null && item.depth != null && layer === 'rooms') {
        const right = x + item.width, bottom = z + item.depth;
        points = [{x,z},{x:right,z},{x:right,z:bottom},{x,z:bottom},{x,z}];
      } else if ('depth' in item && 'width' in item && item.width != null && item.depth != null && layer === 'stairs') {
        points = [{x:x+item.width/2,z:z+item.depth/2}];
      } else points = [{x,z}];
    } else if ('segmentNodeIds' in item && item.segmentNodeIds) {
      const [a,b] = item.segmentNodeIds.map(id => nodes.get(id));
      const t = item.segmentT ?? .5;
      if (a && b) points = [{x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t}];
    } else if ('roomId' in item && item.roomId && 'wall' in item) {
      const room = rooms.get(item.roomId);
      const offset = item.position ?? 0;
      if (room) points = [{
        x: room.x + (item.wall === 'east' ? room.width : item.wall === 'west' ? 0 : offset),
        z: room.z + (item.wall === 'south' ? room.depth : item.wall === 'north' ? 0 : offset),
      }];
    }
    if (!points.length) continue;
    const label = 'label' in item ? item.label : 'type' in item ? item.type : 'Wall';
    steps.push({id:item.id,layer,points,signature:JSON.stringify([item,points]),label:String(label || layer).replaceAll('_',' ')});
  }
  const rank = new Map(order.map((id,i)=>[id,i]));
  return steps.sort((a,b)=>(rank.get(a.id) ?? order.length)-(rank.get(b.id) ?? order.length));
}

// Only hide pending entities. Deletions and non-drawable changes always follow the authoritative draft.
export function visiblePlan(fp: FloorPlanState, pending: Set<string>): FloorPlanState {
  if (!pending.size) return fp;
  const result = {...fp};
  for (const layer of layers) Object.assign(result, {[layer]: (fp[layer] ?? []).filter(item => !pending.has(item.id))});
  return result;
}

export function tracePoints(points: Point[], progress: number) {
  const lengths = points.slice(1).map((p,i) => Math.hypot(p.x-points[i].x,p.z-points[i].z));
  let remaining = lengths.reduce((sum,l) => sum+l,0)*progress;
  const path = [points[0]];
  for (const [i,length] of lengths.entries()) {
    const a = points[i], b = points[i+1];
    if (remaining < length) {
      path.push({x:a.x+(b.x-a.x)*remaining/length,z:a.z+(b.z-a.z)*remaining/length});
      break;
    }
    path.push(b);
    remaining -= length;
  }
  return path;
}
