import { timingSafeEqual } from 'node:crypto';
import { adminClient, type McpPrincipal } from '@/mcp/auth';
import { advanceExportJob, exportJobsEnabled } from '@/mcp/export-jobs';
import { ProjectService } from '@/mcp/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const provided = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret ?? ''}`);
  if (!secret || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return new Response(null, { status: 401 });
  }
  if (!exportJobsEnabled()) return Response.json({ processed: 0 });
  const now = new Date().toISOString();
  const { data, error } = await adminClient().from('mcp_export_jobs').select('id,owner_id,project_id')
    .in('status', ['queued', 'running']).gt('expires_at', now)
    .or(`lease_until.is.null,lease_until.lte.${now}`).order('created_at').limit(3);
  if (error) return Response.json({ error: 'Export queue unavailable.' }, { status: 503 });
  const results = await Promise.all(data.map(async job => {
    const principal: McpPrincipal = { tokenId: 'scheduled-worker', userId: job.owner_id,
      scopes: ['projects:read'], projectIds: [job.project_id] };
    return advanceExportJob(job.id, new ProjectService(principal), principal, new URL(request.url).origin);
  }));
  return Response.json({ processed: results.length, failed: results.filter(result => 'isError' in result && result.isError || result.structuredContent.result.status === 'failed').length });
}
