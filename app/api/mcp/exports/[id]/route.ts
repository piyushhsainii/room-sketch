import { z } from 'zod';
import { adminClient } from '@/mcp/auth';
import { exportJobsEnabled } from '@/mcp/export-jobs';
import { exportSigningKey, verifyExport } from '@/mcp/export-signing';
import { exportMime, exportFormats, type ExportFormat } from '@/mcp/project-export';

export const runtime = 'nodejs';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const missing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const key = exportSigningKey();
  if (!exportJobsEnabled() || !key) return missing();
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  if (!z.string().uuid().safeParse(id).success ||
    !verifyExport(id, Number(query.get('expires')), query.get('signature') ?? '', key)) return missing();
  const { data } = await adminClient().from('mcp_export_jobs')
    .select('format,content,owner_id,projects!inner(user_id)')
    .eq('id', id).eq('status', 'completed').gt('expires_at', new Date().toISOString()).maybeSingle();
  const row = data as unknown as { format: ExportFormat; content: string; owner_id: string; projects: { user_id: string } } | null;
  if (!row?.content || row.owner_id !== row.projects.user_id || !exportFormats.includes(row.format)) return missing();
  const bytes = Uint8Array.from(Buffer.from(row.content, 'base64'));
  return new Response(bytes, { headers: { 'Content-Type': exportMime[row.format], 'Cache-Control': 'private, no-store',
    'Content-Disposition': `attachment; filename="roomsketch-${id.slice(0, 8)}.${row.format}"`, 'X-Content-Type-Options': 'nosniff' } });
}
