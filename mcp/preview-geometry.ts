import { stairPreview } from './stair-preview';
import { Vector3 } from 'three';
import { getBuiltInViews, type CameraView } from '@/components/workspace/lib/camera';
import { MATERIAL_REGISTRY } from '@/components/workspace/lib/constants';
import type { Floor } from '@/components/workspace/lib/floor-data';
import { buildRoofFaces } from '@/components/workspace/lib/roof-geometry';
import { FURNITURE_COLORS } from '@/components/workspace/lib/furniture-constants';
import { gamingParts, isGamingAsset, isRug, RUG_FINISHES, type RugFinish } from '@/components/workspace/lib/gaming-catalog';
import { resolveLightTransform } from '@/components/workspace/lib/lights/resolveLightPosition';
import { positionedOutdoorObjects } from '@/components/workspace/lib/outdoor-anchors';
import { outdoorFootprint } from '@/components/workspace/lib/outdoor-constants';
import type { DesignDocument } from './document';
import { McpToolError } from './errors';
import { physicalWallPanels } from '@/components/workspace/lib/physical-walls';
import { furniture, lineWalls, openingFrames, roomFinishes, zones } from './scene-inspection';

export const PREVIEW_VIEWS = ['plan_2d', 'iso_3d', 'top_down', 'front', 'cutaway', 'xray', 'named_camera', 'exterior'] as const;
export const PREVIEW_MODES = ['solid', 'cutaway', 'xray'] as const;
export type PreviewView = typeof PREVIEW_VIEWS[number];
export type PreviewMode = typeof PREVIEW_MODES[number];
type Point = [number, number, number];
type Face = { points: Point[]; fill: string; opacity: number; order: number };

const DEFAULT_FURNITURE = '#756c8f';
const MAX_FACES = 5000;
const SIDES = ['north', 'east', 'south', 'west'];
const safeColor = (value: unknown, fallback: string) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
const shade = (color: string, factor: number) => '#' + [1, 3, 5].map(idx =>
  Math.min(255, Math.round(parseInt(color.slice(idx, idx + 2), 16) * factor)).toString(16).padStart(2, '0')).join('');
const materialColor = (id: unknown, fallback: string) =>
  typeof id === 'string' && Object.hasOwn(MATERIAL_REGISTRY, id) ? safeColor(MATERIAL_REGISTRY[id].color, fallback) : fallback;

function validCamera(view: unknown): view is CameraView {
  if (typeof view !== 'object' || view === null) return false;
  const camera = view as CameraView;
  const validPoint = (value: unknown) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
  return typeof camera.id === 'string' && typeof camera.label === 'string' && validPoint(camera.position) && validPoint(camera.target);
}

function facing(floor: Floor, view: PreviewView, camera?: string) {
  if (view === 'exterior') return new Vector3(1, .65, 1.4).normalize();
  if (view === 'top_down') return new Vector3(0, 1, .00001).normalize();
  if (view === 'front') return new Vector3(0, 0, 1);
  if (view !== 'named_camera') return new Vector3(1, .86, 1).normalize();
  const named = [...floor.state.savedViews.filter(validCamera), ...getBuiltInViews(floor.state)]
    .find(entry => entry.id === camera || entry.label === camera);
  if (!named) throw new McpToolError('not_found', 'Named view was not found on the selected floor.');
  const normal = new Vector3(...named.position).sub(new Vector3(...named.target));
  if (!normal.lengthSq()) throw new McpToolError('invalid_camera', 'The saved view has no viewing direction.');
  return normal.normalize();
}

export function renderSchematic(document: DesignDocument, floor: Floor, view: PreviewView, mode?: PreviewMode, camera?: string) {
  const normal = facing(floor, view, camera);
  const reference = Math.abs(normal.y) > .999 ? new Vector3(0, 0, -1) : new Vector3(0, 1, 0);
  const right = reference.cross(normal).normalize();
  const up = normal.clone().cross(right).normalize();
  const depth = ([x, y, z]: Point) => x * normal.x + y * normal.y + z * normal.z;
  let fp = floor.state;
  const inspection = view === 'cutaway' || view === 'xray' ? view : mode ?? 'solid';
  const showRoom = view === 'top_down';
  let frames = openingFrames(fp);
  let floorOffset = 0;
  const faces: Face[] = [];
  let truncated = false;
  const add = (points: Point[], fill: string, opacity = 1, order = 0) => {
    if (points.length < 3 || !points.every(point => point.every(Number.isFinite))) return;
    if (faces.length >= MAX_FACES) { truncated = true; return; }
    faces.push({ points: points.map(([x, y, z]) => [x, y + floorOffset, z]), fill, opacity, order });
  };

  const box = (x: number, y: number, z: number, w: number, h: number, d: number, angle: number, color: string, opacity = 1) => {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const transform = (lx: number, lz: number, ly: number): Point => [x + lx * cos - lz * sin, y + ly, z + lx * sin + lz * cos];
    const base = [transform(-w / 2, -d / 2, 0), transform(w / 2, -d / 2, 0), transform(w / 2, d / 2, 0), transform(-w / 2, d / 2, 0)];
    const top = base.map(([px, py, pz]): Point => [px, py + h, pz]);
    for (let i = 0; i < base.length; i++) {
      const j = (i + 1) % base.length;
      const facing = (base[j][2] - base[i][2]) * normal.x - (base[j][0] - base[i][0]) * normal.z;
      if (facing > 0) add([base[i], base[j], top[j], top[i]], shade(color, i % 2 ? .76 : .88), opacity);
    }
    if (normal.y > 0) add(top, shade(color, 1.08), opacity);
  };

  const wall = (a: { x: number; z: number }, b: { x: number; z: number }, height: number, thickness: number,
    color: string, openings: typeof frames, outward = false) => {
    const renderedHeight = inspection === 'cutaway' && outward ? Math.min(.32, height) : height;
    const span = Math.hypot(b.x - a.x, b.z - a.z);
    if (showRoom || renderedHeight <= 0 || span < .001) return;
    const ux = (b.x - a.x) / span, uz = (b.z - a.z) / span;
    const angle = Math.atan2(uz, ux), opacity = inspection === 'xray' ? .2 : 1;
    const slice = (left: number, right: number, bottom: number, top: number) => {
      if (right - left < .001 || top - bottom < .001) return;
      const mid = (left + right) / 2;
      box(a.x + ux * mid, bottom, a.z + uz * mid, right - left, top - bottom, thickness, angle, color, opacity);
    };
    const intervals = openings.filter(({ opening }) => opening.type !== 'railing').map(({ opening, point }) => {
      const mid = (point.x - a.x) * ux + (point.z - a.z) * uz;
      return { opening, left: Math.max(0, mid - opening.width / 2), right: Math.min(span, mid + opening.width / 2) };
    }).sort((first, second) => first.left - second.left);
    let cursor = 0;
    for (const { opening, left, right } of intervals) {
      if (right <= cursor || left >= span) continue;
      slice(cursor, left, 0, renderedHeight);
      const bottom = Math.min(renderedHeight, opening.sillHeight);
      const top = opening.sillHeight + opening.height;
      slice(Math.max(cursor, left), right, 0, bottom);
      const arch = opening.variant === 'opening-archway';
      if (arch) {
        const spring = top - (opening.archRise ?? 0);
        const rise = opening.archRise ?? Math.max(0, height - spring);
        for (let i = 0; i < 12; i++) {
          const t = (i + .5) / 12 * 2 - 1;
          slice(Math.max(cursor, left + (right - left) * i / 12), left + (right - left) * (i + 1) / 12,
            spring + Math.sqrt(1 - t * t) * rise, renderedHeight);
        }
      } else if (opening.variant !== 'opening-passage') slice(Math.max(cursor, left), right, top, renderedHeight);
      cursor = right;
    }
    slice(cursor, span, 0, renderedHeight);
  };

  const sceneFloors = view === 'exterior' ? document.projectFloorPlan.floors.filter(item => item.visible || item.id === floor.id) : [floor];
  for (const floor of sceneFloors) {
  fp = floor.state;
  frames = openingFrames(fp);
  floorOffset = view === 'exterior' ? floor.elevation : 0;
  for (const zone of zones(fp)) {
    const finishes = roomFinishes(document, zone);
    add(zone.polygon.map(point => [point.x, 0, point.z]), materialColor(finishes.floor, '#d7cfbf'), 1, -1);
    if (!zone.rect || zone.rect.wallType !== 'railing') continue;
    const height = zone.rect.wallType === 'railing' ? Math.min(fp.roomHeight, 1.1) : fp.roomHeight;
    const directions = [-normal.z, normal.x, normal.z, -normal.x];
    zone.polygon.forEach((point, i) => wall(point, zone.polygon[(i + 1) % zone.polygon.length], height, zone.rect!.wallThickness ?? .15,
      materialColor(directions[i] > 0 ? finishes.exterior ?? finishes.walls[SIDES[i]] : finishes.walls[SIDES[i]], '#a8aeb1'),
      frames.filter(({ opening, onSegment }) => !onSegment && opening.roomId === zone.id && opening.wall === SIDES[i]), directions[i] > 0));
  }
  const segmentFinishes = new Map(document.sceneConfig.rooms.map(config => [config.roomId, config]));
  for (const segment of lineWalls(fp)) {
    if (segment.type !== 'railing') continue;
    const height = segment.type === 'railing' ? Math.min(segment.height ?? fp.roomHeight, 1.1) : segment.height ?? fp.roomHeight;
    const finish = segmentFinishes.get(segment.id);
    const visibleFace = (segment.b.z - segment.a.z) * normal.x - (segment.b.x - segment.a.x) * normal.z;
    wall(segment.a, segment.b, height, segment.thickness,
      materialColor(visibleFace > 0 ? finish?.exteriorWallMaterial ?? finish?.wallMaterial : finish?.wallMaterial ?? finish?.exteriorWallMaterial, '#a8aeb1'),
      frames.filter(({ opening }) => opening.segmentNodeIds?.includes(segment.a.id) && opening.segmentNodeIds.includes(segment.b.id)),
      visibleFace > 0);
  }
  if (!showRoom) for (const panel of physicalWallPanels(fp)) {
    const dx = panel.b.x - panel.a.x, dz = panel.b.z - panel.a.z;
    const outward = dz * normal.x - dx * normal.z > 0;
    const top = inspection === 'cutaway' && outward ? Math.min(.32, panel.top) : panel.top;
    if (top <= panel.bottom) continue;
    const config = panel.owners.map(id => document.sceneConfig.rooms.find(c => c.roomId === id)).find(Boolean);
    box((panel.a.x + panel.b.x) / 2, panel.bottom, (panel.a.z + panel.b.z) / 2,
      Math.hypot(dx, dz), top - panel.bottom, panel.thickness, Math.atan2(dz, dx),
      materialColor(config?.wallMaterial ?? document.sceneConfig.globalWallMaterial ?? 'paint', '#a8aeb1'), inspection === 'xray' ? .2 : 1);
  }
  if (!showRoom) for (const { opening, point, rotation } of frames) {
    if (opening.type === 'railing' || opening.type === 'opening' || inspection === 'cutaway') continue;
    box(point.x, opening.sillHeight, point.z, opening.width, opening.height, .025, rotation,
      opening.type === 'window' ? '#77bdd4' : '#73685e', opening.type === 'window' ? .58 : .9);
  }
  for (const stair of fp.stairs) {
    if (!stair?.id || !Number.isFinite(stair.width) || !Number.isFinite(stair.depth)) continue;
    const color = materialColor(stair.materialId, '#b9aa91');
    for (const { outline, bottom, top } of stairPreview(stair, fp.roomHeight).treads) {
      if (truncated) break;
      if (stair.type === 'stairs-ramp') {
        const surface: Point[] = outline.map((p, i) => [p.x, i < 2 ? bottom : top, p.z]);
        add(surface, shade(color, 1.08));
        for (let i = 0; i < surface.length; i++) {
          const a = surface[i], b = surface[(i + 1) % surface.length];
          add([a, b, [b[0], b[1] - .1, b[2]], [a[0], a[1] - .1, a[2]]], shade(color, .8));
        }
        continue;
      }
      for (let i = 0; i < outline.length; i++) {
        const a = outline[i], b = outline[(i + 1) % outline.length];
        if ((b.z - a.z) * normal.x <= (b.x - a.x) * normal.z) continue;
        add([[a.x,bottom,a.z], [b.x,bottom,b.z], [b.x,top,b.z], [a.x,top,a.z]], shade(color, .8));
      }
      if (normal.y > 0) add(outline.map(p => [p.x, top, p.z]), shade(color, 1.08));
    }
  }
  for (const item of positionedOutdoorObjects(fp)) {
    const { w, d } = outdoorFootprint(item);
    const decking = /terrace|tile|crosswalk|sidewalk/.test(item.type);
    box(item.x, 0, item.z, w * item.scale, decking ? .035 : .7, d * item.scale, -item.rotation,
      safeColor(item.color, materialColor(item.materialId, decking ? '#b4a68b' : '#819373')));
  }
  const byId = new Map(fp.furniture.map(item => [item.id, item]));
  for (const item of furniture(fp)) {
    if (truncated) break;
    const { cx, cz, hw, hd, rotation } = item.box;
    const w = hw * 2, d = hd * 2, height = item.top - item.bottom;
    const categoryColor = safeColor(FURNITURE_COLORS[item.type as keyof typeof FURNITURE_COLORS], DEFAULT_FURNITURE);
    const color = safeColor(byId.get(item.id)?.finishPalette?.upholstery, materialColor(item.material, categoryColor));
    if (isRug(item.type)) {
      const key = item.material as RugFinish;
      const finish = Object.hasOwn(RUG_FINISHES, key) ? RUG_FINISHES[key].color : '#87685a';
      box(cx, item.bottom + .012, cz, w, Math.min(height, .03), d, rotation, finish);
    } else if (isGamingAsset(item.type) && !showRoom) {
      for (const part of gamingParts(item.type, [w, height, d])) {
        const [px, py, pz] = part.position, [pw, ph, pd] = part.size;
        const c = Math.cos(rotation), s = Math.sin(rotation);
        box(cx + c * px - s * pz, item.bottom + py - ph / 2, cz + s * px + c * pz, pw, ph, pd, rotation - (part.yaw ?? 0),
          shade(safeColor(part.color, color), part.glow ? 1.15 : 1), part.alpha);
      }
    } else {
      box(cx, item.bottom, cz, w, height, d, rotation, color);
    }
  }
  for (const light of fp.lights) {
    if (light.intensity <= 0 || light.type === 'string_lights' || truncated) continue;
    const transform = resolveLightTransform(light, fp);
    if (!transform?.pos.every(Number.isFinite)) continue;
    const [x, y, z] = transform.pos;
    box(x, y, z, light.width ?? .19, .08, .08, transform.rot, safeColor(light.color, '#f7ba51'), .95);
  }

  if (inspection === 'solid' && !showRoom && document.projectFloorPlan.roof) {
    for (const face of buildRoofFaces(document.projectFloorPlan.roof, document.projectFloorPlan.floors)) {
      if (face.floorId === floor.id) add(face.points.map(([x, y, z]) => [x, y - floor.elevation, z] as Point), shade(face.color, face.kind === 'edge' ? .8 : 1), 1);
    }
  }
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const projected = faces.map(face => {
    const points = face.points.map(([x, y, z]) => {
      const px = x * right.x + y * right.y + z * right.z;
      const py = -x * up.x - y * up.y - z * up.z;
      minX = Math.min(minX, px); maxX = Math.max(maxX, px);
      minY = Math.min(minY, py); maxY = Math.max(maxY, py);
      return px.toFixed(4) + ',' + py.toFixed(4);
    });
    return { ...face, points: points.join(' '), depth: face.points.reduce((sum, p) => sum + depth(p), 0) / face.points.length };
  }).sort((a, b) => a.order - b.order || a.depth - b.depth);
  if (!projected.length) { minX = 0; minY = 0; maxX = 5; maxY = 5; }
  const margin = Math.max(.24, Math.max(maxX - minX, maxY - minY) * .055);
  const bg = '<rect x="' + (minX - margin) + '" y="' + (minY - margin) +
    '" width="' + (maxX - minX + margin * 2) + '" height="' + (maxY - minY + margin * 2) + '" fill="#f7f6f2"/>';
  const shapes = projected.map(face => '<polygon points="' + face.points + '" fill="' + face.fill +
    '" fill-opacity="' + face.opacity + '" stroke="' + shade(face.fill, .68) + '" stroke-opacity=".42" stroke-width=".012"/>').join('');
  return { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="720" viewBox="' +
    [minX - margin, minY - margin, maxX - minX + margin * 2, maxY - minY + margin * 2].join(' ') + '">' + bg + shapes + '</svg>', truncated };
}
