import { jsPDF } from 'jspdf';
import { furnitureHeight, positionedFurniture } from '@/components/workspace/lib/indoor-anchors';
import { body, corners } from '@/components/workspace/lib/design-geometry';
import { furnitureYaw } from '@/components/workspace/lib/furniture-transform';
import { rotateOutdoorOffset } from '@/components/workspace/lib/outdoor-anchors';
import { MATERIAL_REGISTRY } from '@/components/workspace/lib/constants';
import { buildDxfDocument } from '@/components/workspace/lib/export/exportDxf';
import { deriveFlatPlan2D } from '@/components/workspace/lib/export/flatten2d';
import { customFurnitureSize, getFurnitureFootprintFor } from '@/components/workspace/lib/furniture-constants';
import { isCustomAsset, packRoomSketchGlb, resolveFurnitureParts, type GlbPart } from '@/components/workspace/lib/custom-furniture';
import type { Floor } from '@/components/workspace/lib/floor-data';
import { buildRoofFaces } from '@/components/workspace/lib/roof-geometry';
import { getFloorContentBounds } from '@/lib/helpers';
import type { DesignDocument } from './document';
import { McpToolError } from './errors';
import { physicalWallPanels } from '@/components/workspace/lib/physical-walls';
import { renderRasterPreviews } from './raster-preview';

export const exportFormats = ['glb', 'png', 'pdf', 'dxf', 'json'] as const;
export type ExportFormat = typeof exportFormats[number];
export const exportMime: Record<ExportFormat, string> = { glb: 'model/gltf-binary', png: 'image/png', pdf: 'application/pdf',
  dxf: 'application/dxf', json: 'application/json' };

const maxBytes = 2 * 1024 * 1024;

function exportFloor(document: DesignDocument, floorId?: string) {
  const id = floorId ?? document.projectFloorPlan.activeFloorId;
  const floor = document.projectFloorPlan.floors.find(floor => floor.id === id) ?? (!floorId ? document.projectFloorPlan.floors[0] : undefined);
  if (!floor) throw new McpToolError('not_found', 'Export floor unavailable.');
  return floor;
}

function planPdf(floor: Floor, name: string, revision: string | null) {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const footprints = floor.state.furniture.map(item => corners(body(item, floor.state).box));
  const bounds = getFloorContentBounds({ ...floor.state, furniture: floor.state.furniture.map(item => positionedFurniture(item, floor.state)) })
    ?? { minX: 0, minZ: 0, maxX: 5, maxZ: 5 };
  for (const points of footprints) for (const point of points) {
    bounds.minX = Math.min(bounds.minX, point.x);
    bounds.maxX = Math.max(bounds.maxX, point.x);
    bounds.minZ = Math.min(bounds.minZ, point.z);
    bounds.maxZ = Math.max(bounds.maxZ, point.z);
  }
  const span = { x: Math.max(1, bounds.maxX - bounds.minX), z: Math.max(1, bounds.maxZ - bounds.minZ) };
  const unit = Math.min(255 / span.x, 139 / span.z);
  const x = (world: number) => 18 + (world - bounds.minX) * unit;
  const z = (world: number) => 19 + (world - bounds.minZ) * unit;
  const flat = deriveFlatPlan2D(floor.state);
  pdf.setDrawColor('#334155').setLineWidth(0.6);
  for (const wall of flat.wallPieces) {
    if (wall.wallType !== 'open') pdf.line(x(wall.a.x), z(wall.a.z), x(wall.b.x), z(wall.b.z));
  }
  pdf.setDrawColor('#94a3b8').setLineWidth(0.25);
  for (const points of footprints) {
    points.forEach((a, index) => {
      const b = points[(index + 1) % points.length];
      pdf.line(x(a.x), z(a.z), x(b.x), z(b.z));
    });
  }
  for (const item of flat.openings) {
    const dx = Math.cos(item.angle) * item.width / 2;
    const dz = Math.sin(item.angle) * item.width / 2;
    pdf.setDrawColor(item.kind === 'window' ? '#0369a1' : '#475569').setLineWidth(0.85)
      .line(x(item.wx - dx), z(item.wz - dz), x(item.wx + dx), z(item.wz + dz));
  }
  pdf.setFontSize(9).setTextColor('#0f172a');
  for (const label of flat.labels.filter(label => label.kind === 'room'))
    pdf.text(label.text.slice(0, 50), x(label.x), z(label.z), { align: 'center' });
  const bar = unit < 8 ? 5 : unit < 40 ? 1 : 0.5;
  pdf.setDrawColor('#0f172a').setLineWidth(0.8).line(18, 167, 18 + bar * unit, 167);
  pdf.text(`${bar} m`, 18, 172);
  pdf.setLineWidth(0.3).rect(14, 177, 269, 23);
  pdf.setFontSize(13).text(name.slice(0, 84), 18, 184);
  pdf.setFontSize(9).text(`${floor.label.slice(0, 40)} · Saved revision ${revision?.slice(0, 8) ?? 'legacy'}`, 18, 191);
  pdf.text('Dark line · Wall   Blue line · Window   Light outline · Furniture', 18, 197);
  pdf.text('Schematic plan', 279, 191, { align: 'right' });
  return Buffer.from(pdf.output('arraybuffer'));
}

function sceneGlb(document: DesignDocument, floors: Floor[]) {
  const parts: GlbPart[] = [];
  for (const face of buildRoofFaces(document.projectFloorPlan.roof, document.projectFloorPlan.floors)) {
    if (!floors.some(floor => floor.id === face.floorId)) continue;
    const points = face.kind === 'surface' ? [...face.points].reverse() : face.points;
    const vertices: number[] = [];
    for (let i = 1; i < points.length - 1; i++) for (const point of [points[0], points[i], points[i + 1]]) vertices.push(...point);
    parts.push({ shape: 'box', vertices, position: [0, 0, 0], size: [1, 1, 1], color: face.color, metalness: 0, alpha: 1, roughness: .78 });
  }
  const config = document.sceneConfig;
  const materials = new Map(config.rooms.map(room => [room.roomId, room]));
  const box = (position: GlbPart['position'], size: GlbPart['size'], material: string, yaw = 0) => {
    const style = MATERIAL_REGISTRY[material] ?? MATERIAL_REGISTRY.paint;
    parts.push({ shape: 'box', position, size, color: style.color, roughness: style.roughness,
      metalness: style.metalness ?? 0, alpha: 1, yaw });
  };
  for (const floor of floors) {
    const elevation = floor.elevation;
    for (const room of floor.state.rooms) {
      const style = materials.get(room.id);
      box([room.x + room.width / 2, elevation - 0.05, room.z + room.depth / 2],
        [room.width, 0.1, room.depth], style?.floorMaterial ?? config.globalFloorMaterial ?? 'plain');
    }
    for (const wall of physicalWallPanels(floor.state)) {
      const dx = wall.b.x - wall.a.x, dz = wall.b.z - wall.a.z;
      const length = Math.hypot(dx, dz);
      if (length < 0.001) continue;
      box([(wall.a.x + wall.b.x) / 2, elevation + (wall.bottom + wall.top) / 2, (wall.a.z + wall.b.z) / 2],
        [length, wall.top - wall.bottom, wall.thickness], materials.get(wall.owners[0])?.wallMaterial ?? config.globalWallMaterial ?? 'paint',
        -Math.atan2(dz, dx));
    }
    for (const raw of floor.state.furniture) {
      const item = positionedFurniture(raw, floor.state);
      const yaw = furnitureYaw(item.rotation, item.rotationOffset);
      if (isCustomAsset(item.type)) {
        const size = customFurnitureSize(item, item.type);
        for (const part of resolveFurnitureParts(item.type, size, item.finishPalette, item.modelParts)) {
          const [x, y, z] = part.position;
          const offset = rotateOutdoorOffset(x, z, yaw);
          parts.push({ ...part, yaw: (part.yaw ?? 0) + yaw,
            position: [item.x + offset.x, elevation + (item.heightOffset ?? 0) + y, item.z + offset.z] });
        }
      } else {
        const { w, d } = getFurnitureFootprintFor(item);
        const h = furnitureHeight(item);
        box([item.x, elevation + (item.heightOffset ?? 0) + h / 2, item.z], [w, h, d], item.materialId ?? 'wood', yaw);
      }
      if (parts.length > 5000) throw new McpToolError('export_limit', 'This GLB exceeds 5,000 mesh parts. Export one floor.');
    }
  }
  if (parts.length > 5000) throw new McpToolError('export_limit', 'This GLB exceeds 5,000 mesh parts. Export one floor.');
  if (!parts.length) throw new McpToolError('empty_export', 'Add geometry before exporting a GLB.');
  return Buffer.from(packRoomSketchGlb(parts));
}

export async function buildProjectExport(document: DesignDocument, name: string, format: ExportFormat, floorId?: string) {
  const floor = exportFloor(document, floorId);
  const floors = floorId ? [floor] : document.projectFloorPlan.floors;
  let bytes: Buffer;
  switch (format) {
    case 'json':
      bytes = Buffer.from(JSON.stringify({ ...document, projectFloorPlan: {
        ...document.projectFloorPlan, floors, activeFloorId: floor.id } }, null, 2));
      break;
    case 'dxf':
      bytes = Buffer.from(buildDxfDocument(floor.state));
      break;
    case 'pdf':
      bytes = planPdf(floor, name, document.revision);
      break;
    case 'glb':
      bytes = sceneGlb(document, floors);
      break;
    case 'png': {
      const { images } = await renderRasterPreviews(document, { floor: floor.id, views: ['plan_2d'], size: 1024 });
      if (!images[0]) throw new McpToolError('render_unavailable', 'PNG rendering is unavailable. Try PDF or DXF for a floor plan.');
      bytes = Buffer.from(images[0].data, 'base64');
      break;
    }
  }
  if (bytes.length > maxBytes) throw new McpToolError('export_limit', 'This export exceeds 2 MiB. Export one floor.');
  return bytes;
}
