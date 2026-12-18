import { seatFront } from '@/components/workspace/lib/furniture-transform';
import { positionedOutdoorObjects } from '@/components/workspace/lib/outdoor-anchors';
import type { DesignDocument } from './document';
import { McpToolError } from './errors';
import { FURNITURE_COLORS, getFurnitureFootprintFor } from '@/components/workspace/lib/furniture-constants';
import { MATERIAL_REGISTRY } from '@/components/workspace/lib/constants';
import { positionedFurniture } from '@/components/workspace/lib/indoor-anchors';
import { resolveLightTransform } from '@/components/workspace/lib/lights/resolveLightPosition';
import { outdoorBounds, outdoorFootprint, OUTDOOR_OBJECT_LABELS } from '@/components/workspace/lib/outdoor-constants';
import { stairCutoutFootprint } from '@/components/workspace/lib/stairs-constants';

function escape(text: string) { return text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!); }
const safeColor = (color: unknown, fallback: string) => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback;

/** Portable SVG only: no scripts, external URLs, HTML, or untrusted markup. */
export function renderPreview(document: DesignDocument, floorId: string, styled = false, size = { width: 960, height: 720 }) {
  const floor = document.projectFloorPlan.floors.find(floor => floor.id === floorId);
  if (!floor) throw new McpToolError('not_found', 'Floor not found.');
  const fp = floor.state;
  const exterior = positionedOutdoorObjects(fp).map(item => {
    const footprint = outdoorFootprint(item);
    return { item, w: footprint.w * item.scale, d: footprint.d * item.scale };
  });
  const pieces = styled ? fp.furniture.map(item => positionedFurniture(item, fp)) : fp.furniture;
  const points = [...fp.rooms.flatMap(room => [{ x: room.x, z: room.z }, { x: room.x + room.width, z: room.z + room.depth }]),
    ...fp.lineNodes, ...(styled ? fp.stairs.flatMap(stairCutoutFootprint) : []), ...pieces.flatMap(item => {
      if (!styled) return [{ x: item.x, z: item.z }];
      const size = getFurnitureFootprintFor(item);
      const radius = Math.hypot(size.w, size.d) / 2;
      return [{ x: item.x - radius, z: item.z - radius }, { x: item.x + radius, z: item.z + radius }];
    }), ...exterior.flatMap(({ item }) => {
      const { minX, minZ, maxX, maxZ } = outdoorBounds(item);
      return [{ x: minX, z: minZ }, { x: maxX, z: maxZ }];
    })];
  const origin = styled && points.length ? points[0] : { x: 0, z: 0 };
  const minX = Math.min(origin.x, ...points.map(p => p.x)) - 1, minZ = Math.min(origin.z, ...points.map(p => p.z)) - 1;
  const width = Math.max(5, ...points.map(p => p.x - minX)) + 1, height = Math.max(5, ...points.map(p => p.z - minZ)) + 1;
  const styles = new Map(document.sceneConfig.rooms.map(config => [config.roomId, config]));
  const nameTags: string[] = [];
  const rooms = fp.rooms.map((room, index) => {
    const id = styles.get(room.id)?.floorMaterial ?? document.sceneConfig.globalFloorMaterial;
    const color = styled ? safeColor(MATERIAL_REGISTRY[id]?.color, '#e9e5dc') : '#eef2ff';
    const text = room.label.slice(0, 120);
    const scale = Math.min(.02, Math.max(.004, (room.width - .3) / Math.max(20, text.length * 7)));
    // Integer glyph sizes avoid rasterizer-dependent subpixel font inflation in metre viewBoxes.
    const label = `<defs><clipPath id="label-${index}"><rect x="${room.x + .1}" y="${room.z + .1}" width="${Math.max(.01, room.width - .2)}" height="${Math.max(.01, room.depth - .2)}"/></clipPath></defs><g clip-path="url(#label-${index})"><text transform="translate(${room.x + room.width / 2} ${room.z + room.depth / 2}) scale(${scale})" text-anchor="middle" font-size="12" fill="#253347" font-family="sans-serif">${escape(text)}</text></g>`;
    if (styled) nameTags.push(label);
    return `<g><rect x="${room.x}" y="${room.z}" width="${room.width}" height="${room.depth}" fill="${color}" stroke="#334155" stroke-width="0.12"/>${styled ? '' : label}</g>`;
  }).join('');
  const nodes = new Map(fp.lineNodes.map(node => [node.id, node]));
  const polygons = fp.closedShapes.map(shape => {
    const points = shape.nodeIds.map(id => nodes.get(id)).filter(point => point !== undefined);
    const material = styles.get(shape.id)?.floorMaterial ?? shape.floorMaterial ?? document.sceneConfig.globalFloorMaterial;
    const fill = styled ? safeColor(MATERIAL_REGISTRY[material]?.color, '#e9e5dc') : '#eef2ff';
    if (shape.cutout?.enabled) return '';
    if (shape.label && points.length) {
      const x = points.reduce((n, p) => n + p.x, 0) / points.length, z = points.reduce((n, p) => n + p.z, 0) / points.length;
      nameTags.push(`<text transform="translate(${x} ${z}) scale(.018)" text-anchor="middle" font-size="12" fill="#253347" font-family="sans-serif">${escape(shape.label.slice(0, 80))}</text>`);
    }
    return '<polygon points="' + points.map(p => p.x + ',' + p.z).join(' ') + '" fill="' + fill + '"><title>' + escape(shape.label ?? 'Polygon room') + '</title></polygon>';
  }).join('');
  const segmentOpenings = fp.openings.filter(item => item.segmentNodeIds).map(item => {
    const a = nodes.get(item.segmentNodeIds![0]), b = nodes.get(item.segmentNodeIds![1]);
    if (!a || !b) return '';
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (!length) return '';
    const t = item.segmentT ?? 0, dx = (b.x - a.x) / length * item.width / 2, dz = (b.z - a.z) / length * item.width / 2;
    const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    return '<line x1="' + (x - dx) + '" y1="' + (z - dz) + '" x2="' + (x + dx) + '" y2="' + (z + dz) + '" stroke="' + (item.type === 'window' ? '#0ea5e9' : '#f59e0b') + '" stroke-width="0.18"/>';
  }).join('');
  const walls = fp.lineSegments.map(segment => `<polyline points="${segment.nodeIds.map(id => nodes.get(id)).filter(p => p !== undefined).map(p => `${p.x},${p.z}`).join(' ')}" fill="none" stroke="#334155" stroke-width="${segment.thickness}"/>`).join('');
  const furniture = pieces.map(item => {
    const { w, d } = getFurnitureFootprintFor(item);
    const color = styled ? safeColor(FURNITURE_COLORS[item.type], '#756c8f') : '#cbd5e1';
    const outline = `<rect x="${item.x - w / 2}" y="${item.z - d / 2}" width="${w}" height="${d}" transform="rotate(${item.rotation * 180 / Math.PI} ${item.x} ${item.z})" fill="${color}" stroke="#64748b" stroke-width="0.03"/>`;
    const front = seatFront(item);
    if (!front) return outline;
    const scale = Math.min(w, d, .7);
    const degrees = Math.round(Math.atan2(front.z, front.x) * 1800 / Math.PI) / 10;
    return outline + `<path data-seat-front="" d="M-.21 0H.21M.09 -.12L.21 0 .09 .12" transform="translate(${item.x} ${item.z}) rotate(${degrees}) scale(${scale})" fill="none" stroke="${styled ? '#fff' : '#334155'}" stroke-width=".065"><title>Seat faces this way</title></path>`;
  }).join('');
  const openings = fp.openings.filter(item => !item.segmentNodeIds).map(item => {
    const room = fp.rooms.find(room => room.id === item.roomId); if (!room) return '';
    const horizontal = item.wall === 'north' || item.wall === 'south';
    const x = room.x + (horizontal ? item.position - item.width / 2 : item.wall === 'east' ? room.width : 0);
    const z = room.z + (!horizontal ? item.position - item.width / 2 : item.wall === 'south' ? room.depth : 0);
    return `<line x1="${x}" y1="${z}" x2="${x + (horizontal ? item.width : 0)}" y2="${z + (horizontal ? 0 : item.width)}" stroke="${item.type === 'window' ? '#0ea5e9' : '#f59e0b'}" stroke-width="0.14"/>`;
  }).join('');
  const outdoor = exterior.map(({ item, w, d }) => {
    const title = escape(Object.hasOwn(OUTDOOR_OBJECT_LABELS, item.type) ? OUTDOOR_OBJECT_LABELS[item.type] : item.type);
    const shape = item.type === 'patio_umbrella'
      ? `<ellipse cx="0" cy="0" rx="${w / 2}" ry="${d / 2}" fill="#a6b49c"/>`
      : `<rect x="${-w / 2}" y="${-d / 2}" width="${w}" height="${d}" fill="#dcd8cf"/>`;
    return `<g transform="translate(${item.x} ${item.z}) rotate(${item.rotation * 180 / Math.PI})"><title>${title}</title>${shape}</g>`;
  }).join('');
  const signs = fp.wallDecor.filter(item => item.text && !item.segmentNodeIds).map(item => {
    const room = fp.rooms.find(room => room.id === item.roomId);
    if (!room || !item.wall) return '';
    const x = room.x + (item.wall === 'west' ? 0 : item.wall === 'east' ? room.width : item.position);
    const z = room.z + (item.wall === 'north' ? 0 : item.wall === 'south' ? room.depth : item.position);
    return `<circle cx="${x}" cy="${z}" r="0.11" fill="#705838"><title>${escape(item.text!)}</title></circle>`;
  }).join('');
  const lights = fp.lights.map(item => {
    const room = fp.rooms.find(room => room.id === item.roomId);
    const transform = styled && item.type !== 'string_lights' ? resolveLightTransform(item, fp) : null;
    const x = transform?.pos[0] ?? item.x ?? (room && item.position !== undefined ? room.x + (item.wall === 'west' ? 0 : item.wall === 'east' ? room.width : item.position) : undefined);
    const z = transform?.pos[2] ?? item.z ?? (room && item.position !== undefined ? room.z + (item.wall === 'north' ? 0 : item.wall === 'south' ? room.depth : item.position) : undefined);
    const color = styled ? safeColor(item.color, '#e8a436') : '#e8a436';
    return x === undefined || z === undefined ? '' : `<circle cx="${x}" cy="${z}" r="0.07" fill="${color}"/>`;
  }).join('');
  const stairs = fp.stairs.map(stair => {
    const footprint = stairCutoutFootprint(stair), cx = stair.x + stair.width / 2, cz = stair.z + stair.depth / 2;
    const treads = Array.from({ length: Math.min(24, stair.steps ?? stair.steps1 ?? 12) }, (_, i) => {
      const z = stair.z + stair.depth * (stair.type === 'stairs-u' ? .75 : 1) * (i + 1) / ((stair.steps ?? stair.steps1 ?? 12) + 1);
      if (stair.type === 'stairs-u') return `<path d="M ${stair.x} ${z} H ${stair.x + stair.width * .45} M ${stair.x + stair.width * .55} ${z} H ${stair.x + stair.width}" stroke="#8c8c84" stroke-width=".015"/>`;
      return `<line x1="${stair.x}" y1="${z}" x2="${stair.x + stair.width}" y2="${z}" stroke="#8c8c84" stroke-width=".015"/>`;
    }).join('');
    const arrow = stair.type === 'stairs-u'
      ? `M ${stair.x + stair.width * .25} ${stair.z + .2} V ${stair.z + stair.depth * .85} H ${stair.x + stair.width * .75} V ${stair.z + .2} m -.1 .15 l .1 -.15 l .1 .15`
      : stair.type === 'stairs-l'
        ? `M ${stair.x + stair.width * .2} ${stair.z + .2} V ${stair.z + stair.depth * .8} H ${stair.x + stair.width - .2} m -.15 -.1 l .15 .1 l -.15 .1`
        : `M ${cx} ${stair.z + .25} V ${stair.z + stair.depth - .25} m -.12 -.17 l .12 .17 l .12 -.17`;
    return `<polygon points="${footprint.map(p => p.x + ',' + p.z).join(' ')}" fill="#d7d2c7" stroke="#646862" stroke-width=".035"/><g transform="rotate(${-stair.rotation * 180 / Math.PI} ${cx} ${cz})">${treads}<path d="${arrow}" fill="none" stroke="#464d44" stroke-width=".035"/></g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minZ} ${width} ${height}" width="${size.width}" height="${size.height}" role="img" aria-label="${escape(floor.label)}"><rect x="${minX}" y="${minZ}" width="${width}" height="${height}" fill="white"/>${outdoor}${rooms}${polygons}${walls}${stairs}${furniture}${openings}${segmentOpenings}${signs}${lights}${nameTags.join('')}</svg>`;
}
