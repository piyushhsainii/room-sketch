import 'server-only';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { buildFurnitureGlb, modelBounds, resolveFurnitureParts, type Dimensions } from '@/components/workspace/lib/custom-furniture';
import { McpToolError } from './errors';
import { furniturePaletteSchema, modelPartsSchema, projectIdSchema } from './schemas';

const meters = z.number().finite().min(.05).max(10);
const text = (limit: number) => z.string().trim().min(1).max(limit);
const proposalLifetime = 15 * 60;
export const maxProposalBytes = 15 * 1024;
export const proposalIdSchema = z.string().min(45).max(maxProposalBytes).regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);

export const customSpecFields = {
  name: text(100), intent: text(400), style: text(80).optional(), units: z.literal('m').default('m'),
  dimensions: z.object({ w: meters, d: meters, h: meters }).strict(),
  palette: furniturePaletteSchema.optional(),
  parts: modelPartsSchema.describe('Declarative box/cylinder parts with metre size and centre position. The compiled asset is normalized to the requested floor-centred dimensions.'),
};
const specSchema = z.object(customSpecFields).strict();
export type CustomSpec = z.output<typeof specSchema>;

const claimSchema = z.object({ version: z.literal(1), id: z.string().uuid(), project_id: projectIdSchema,
  user_id: z.string().uuid(), token_id: z.string().uuid(), expires_at: z.number().int(), replaces_id: z.string().uuid().optional(), spec: specSchema }).strict();
export type CustomProposal = z.output<typeof claimSchema>;

export function customObjectsEnabled() {
  return (process.env.MCP_CUSTOM_OBJECTS ?? String(process.env.NODE_ENV !== 'production')) === 'true';
}

function proposalKey() {
  const key = process.env.MCP_CUSTOM_PROPOSAL_SECRET;
  if (!key || Buffer.byteLength(key) < 32) throw new McpToolError('unavailable', 'Custom object approval signing is unavailable.');
  return key;
}

const signature = (body: string) => createHmac('sha256', proposalKey()).update(`RoomSketch custom object v1\n${body}`).digest();

export function signCustomProposal(input: Pick<CustomProposal, 'project_id' | 'user_id' | 'token_id' | 'spec' | 'replaces_id'>, now = Date.now()) {
  const proposal = claimSchema.parse({ ...input, version: 1, id: randomUUID(), expires_at: Math.floor(now / 1000) + proposalLifetime });
  const body = Buffer.from(JSON.stringify(proposal)).toString('base64url');
  const proposal_id = `${body}.${signature(body).toString('base64url')}`;
  if (proposal_id.length > maxProposalBytes) throw new McpToolError('document_limit', 'Custom proposal is too large. Reduce the part count or labels.');
  return { proposal_id, proposal };
}

export function readCustomProposal(input: unknown, now = Date.now()) {
  const invalid = () => new McpToolError('invalid_proposal', 'This custom-object proposal is invalid. Request a new proposal.');
  const parsed = proposalIdSchema.safeParse(input);
  if (!parsed.success) throw invalid();
  const [body, tag] = parsed.data.split('.');
  const received = Buffer.from(tag, 'base64url');
  if (received.toString('base64url') !== tag || !timingSafeEqual(received, signature(body))) throw invalid();
  let raw: unknown;
  try { raw = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); }
  catch { throw invalid(); }
  const validated = claimSchema.safeParse(raw);
  if (!validated.success) throw invalid();
  if (validated.data.expires_at <= Math.floor(now / 1000)) throw new McpToolError('proposal_expired', 'This approval request expired. Request a new proposal.');
  return validated.data;
}

function checkedParts(spec: CustomSpec) {
  const { w, d, h } = spec.dimensions;
  const size: Dimensions = [w, h, d];
  const bounds = modelBounds(spec.parts);
  if (bounds.size.some(value => value > 10) || bounds.size.some((value, axis) => size[axis] / value > 40))
    throw new McpToolError('invalid_geometry', 'Part bounds must fit within ten metres with a reasonable scale for the requested dimensions.');
  return { size, parts: resolveFurnitureParts('custom_model', size, spec.palette, spec.parts) };
}

export function compileCustomSpec(input: CustomSpec) {
  const spec = specSchema.parse(input);
  const { size, parts } = checkedParts(spec);
  const triangleEstimate = parts.reduce((total, part) => total + (part.shape === 'box' ? 12 : 96), 0);
  if (triangleEstimate > 20_000) throw new McpToolError('document_limit', 'A custom GLB supports at most 20,000 triangles.');
  const binary = Buffer.from(buildFurnitureGlb('custom_model', size, spec.palette, spec.parts));
  const jsonEnd = 20 + binary.readUInt32LE(12);
  if (binary.length > 256 * 1024 || binary.toString('ascii', 0, 4) !== 'glTF' || binary.readUInt32LE(4) !== 2 ||
      binary.readUInt32LE(8) !== binary.length || binary.readUInt32LE(16) !== 0x4e4f534a ||
      jsonEnd + 8 + binary.readUInt32LE(jsonEnd) !== binary.length || binary.readUInt32LE(jsonEnd + 4) !== 0x004e4942)
    throw new McpToolError('invalid_model', 'The generated GLB did not pass container validation.');
  const manifest = JSON.parse(binary.toString('utf8', 20, jsonEnd));
  if (manifest.asset.version !== '2.0' || manifest.nodes.length !== spec.parts.length || manifest.materials.length > 32 ||
      manifest.images?.length || manifest.buffers.length !== 1 || manifest.buffers[0].uri)
    throw new McpToolError('invalid_model', 'The generated GLB did not pass embedded asset validation.');
  const triangleCount = manifest.meshes.reduce((total: number, mesh: { primitives: { indices: number }[] }) =>
    total + mesh.primitives.reduce((subtotal, primitive) => subtotal + manifest.accessors[primitive.indices].count / 3, 0), 0);
  if (triangleCount !== triangleEstimate) throw new McpToolError('invalid_model', 'The generated GLB triangle count differs from its proposal.');
  return { binary, triangleCount };
}

export function customObjectPreview(spec: CustomSpec) {
  const { size: [width, height, depth], parts } = checkedParts(spec);
  const scale = 110 / Math.max(width, height, depth);
  const render = (side: 'plan' | 'front') => parts.map(part => {
    const [w, h, d] = part.size, [x, y, z] = part.position;
    const cx = (side === 'plan' ? 74 : 226) + x * scale;
    const cy = side === 'plan' ? 82 + z * scale : 82 + (height / 2 - y) * scale;
    const horizontal = w * scale, vertical = (side === 'plan' ? d : h) * scale;
    const paint = `fill="${part.color}" fill-opacity="${part.alpha}" stroke="#111827" stroke-width=".7"`;
    return side === 'plan' && part.shape === 'cylinder' ? `<ellipse cx="${cx}" cy="${cy}" rx="${horizontal / 2}" ry="${vertical / 2}" ${paint}/>` :
      `<rect x="${cx - horizontal / 2}" y="${cy - vertical / 2}" width="${horizontal}" height="${vertical}" ${paint}/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 150"><rect width="300" height="150" fill="#F1F5F9"/><text x="20" y="19" fill="#334155" font-family="sans-serif" font-size="12">Plan</text><text x="172" y="19" fill="#334155" font-family="sans-serif" font-size="12">Front</text>${render('plan')}${render('front')}</svg>`;
}
