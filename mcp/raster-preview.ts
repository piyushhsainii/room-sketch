import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ImageContent } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { designBriefSchema, requestTextSchema } from './design-completion';
import type { DesignDocument } from './document';
import { McpToolError } from './errors';
import { toolFailure, toolResult } from './tool-response';
import { renderPreview } from './preview';
import { PREVIEW_MODES, PREVIEW_VIEWS, renderSchematic, type PreviewMode, type PreviewView } from './preview-geometry';
import { autoRepairSchema, operationsSchema, projectIdSchema, revisionSchema, type Operation } from './schemas';
import { stageDesignPreview } from './stage-preview';

const MAX_PNG_BYTES = 360 * 1024;
const MAX_SVG_INPUT = 768 * 1024;
const MAX_SVG_FALLBACK = 32 * 1024;
const RENDER_BUDGET_MS = 15000;
const viewList = z.array(z.enum(PREVIEW_VIEWS)).min(1).max(4);
type RenderOptions = { floor?: string; views: PreviewView[]; mode?: PreviewMode; size?: number; camera?: string };
type Rasterize = (svg: string, width: number, seconds: number) => Promise<{ data: Buffer; width: number; height: number }>;

export function rasterPreviewEnabled(flag = process.env.MCP_RENDER_PREVIEW, environment = process.env.NODE_ENV) {
  return flag === undefined ? environment !== 'production' : flag === 'true';
}

async function rasterize(svg: string, width: number, seconds: number) {
  const { default: sharp } = await import('sharp');
  const { data, info } = await sharp(Buffer.from(svg), { limitInputPixels: 1024 ** 2 })
    .resize({ width, height: width, fit: 'inside' }).flatten({ background: '#ffffff' })
    .timeout({ seconds }).png({ compressionLevel: 6 }).toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

export async function renderRasterPreviews(document: DesignDocument, options: RenderOptions, raster: Rasterize = rasterize) {
  const desiredFloor = options.floor ?? document.projectFloorPlan.activeFloorId;
  const floor = document.projectFloorPlan.floors.find(item => item.id === desiredFloor) ?? (options.floor ? undefined : document.projectFloorPlan.floors[0]);
  if (!floor) throw new McpToolError('not_found', 'Floor not found.');
  if (options.views.includes('named_camera') && !options.camera) throw new McpToolError('invalid_camera', 'Supply a saved camera ID or label.');
  const images: ImageContent[] = [];
  const views: { view: PreviewView; content_index?: number; width?: number; height?: number; bytes?: number;
    fallback?: { mime_type?: 'image/svg+xml'; svg?: string; tool?: 'get_preview'; floor_id?: string; snapshot?: 'saved' } }[] = [];
  const warnings: string[] = [];
  const started = performance.now();
  const withinBudget = (svg: string, width: number) => {
    const remaining = (RENDER_BUDGET_MS - (performance.now() - started)) / 1000;
    if (remaining < 1) throw new Error('Rendering time budget used.');
    return raster(svg, width, Math.min(5, Math.floor(remaining)));
  };
  for (const view of new Set(options.views)) {
    const drawing = view === 'plan_2d' ? { svg: renderPreview(document, floor.id, true), truncated: false } :
      renderSchematic(document, floor, view, options.mode, options.camera);
    if (drawing.truncated) warnings.push(view + ' reached the drawing budget. Some shapes are omitted.');
    const svgBytes = Buffer.byteLength(drawing.svg);
    try {
      if (svgBytes > MAX_SVG_INPUT) throw new Error('Scene drawing exceeds the raster budget.');
      const width = options.size ?? 768;
      let image = await withinBudget(drawing.svg, width);
      if (image.data.length > MAX_PNG_BYTES && width > 384) image = await withinBudget(drawing.svg, 384);
      if (image.data.length > MAX_PNG_BYTES) throw new Error('Rendered image exceeds the response budget.');
      images.push({ type: 'image', mimeType: 'image/png', data: image.data.toString('base64') });
      views.push({ view, content_index: images.length, width: image.width, height: image.height, bytes: image.data.length });
    } catch {
      warnings.push(view + ' PNG unavailable. Use the indicated schematic fallback.');
      views.push({ view, fallback: svgBytes <= MAX_SVG_FALLBACK ? { mime_type: 'image/svg+xml', svg: drawing.svg } :
        { tool: 'get_preview', floor_id: floor.id, snapshot: 'saved' } });
    }
  }
  return { images, data: { revision: document.revision, floor_id: floor.id, render_kind: 'schematic', views, warnings } };
}

export function registerRasterPreviewTool(server: McpServer, service: {
  get(projectId: string): Promise<{ name: string; document: DesignDocument }>;
  plan(): Promise<{ features: ReadonlySet<string> }>;
}, resolveOperations?: (projectId: string, operations: Operation[]) => Promise<Operation[]>) {
  if (!rasterPreviewEnabled()) return;
  server.registerTool('render_preview', {
    description: 'Render model-readable PNGs of a saved revision or draft operations. Pass the same draft and base_revision as preview_changes to review it before applying. Use get_preview for an SVG plan.',
    inputSchema: { project_id: projectIdSchema, floor: z.string().min(1).max(200).optional().describe('Saved floor ID or floor ref created by the draft.'),
      views: viewList,
      mode: z.enum(PREVIEW_MODES).optional(), size: z.number().int().min(320).max(1024).optional().describe('Maximum output dimension in pixels.'),
      camera: z.string().min(1).max(120).optional().describe('Saved camera ID or label, required for named_camera.'),
      base_revision: revisionSchema.optional(), operations: operationsSchema.optional(),
      design_brief: designBriefSchema.optional(), request_text: requestTextSchema.optional(), auto_repair: autoRepairSchema },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ project_id, base_revision, operations, design_brief, request_text, auto_repair, floor, ...options }) => {
    try {
      const project = await service.get(project_id);
      if (base_revision !== undefined && base_revision !== project.document.revision) {
        throw new McpToolError('revision_conflict', 'The saved revision changed. Rebuild and preview against the current project.', {
          base_revision, current_revision: project.document.revision, retryable: true,
        });
      }
      if (!operations && (design_brief || request_text || auto_repair))
        throw new McpToolError('invalid_request', 'Supply operations to render draft changes.');
      const resolved = operations && (resolveOperations ? await resolveOperations(project_id, operations) : operations);
      const draft = resolved && stageDesignPreview(project, resolved, (await service.plan()).features.has('fullMaterials'),
        { designBrief: design_brief, requestText: request_text, ...(auto_repair && { autoRepair: true }) }).preview;
      const targetFloor = floor ? draft?.refs[floor] ?? floor : undefined;
      const rendered = await renderRasterPreviews(draft?.document ?? project.document, { ...options, floor: targetFloor });
      const { images } = rendered;
      const data = { ...rendered.data, snapshot: draft ? 'draft' : 'saved', base_revision: project.document.revision };
      const response = toolResult(data);
      return { ...response, content: [...response.content, ...images] };
    } catch (error) {
      return toolFailure(error);
    }
  });
}
