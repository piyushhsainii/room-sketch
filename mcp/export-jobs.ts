import { randomUUID } from 'node:crypto';
import 'server-only';
import { after } from 'next/server';
import { payloadHash } from './payload-hash';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { migrateToMultiFloor } from '@/components/workspace/lib/migrateToMultiFloor';
import { adminClient, authorize, type McpPrincipal } from './auth';
import { parseDocument } from './document-schema';
import { McpToolError } from './errors';
import { exportSigningKey, exportDownload } from './export-signing';
import { buildProjectExport, exportFormats, type ExportFormat } from './project-export';
import { projectIdSchema } from './schemas';
import type { ProjectService } from './service';
import { toolFailure, toolResult } from './tool-response';

export const exportJobsEnabled = () => (process.env.MCP_EXPORT_JOBS ?? String(process.env.NODE_ENV !== 'production')) === 'true';

function requireSigningKey() {
  const key = exportSigningKey();
  if (!key) throw new McpToolError('unavailable', 'Export downloads need MCP_EXPORT_SIGNING_KEY with at least 32 bytes.');
  return key;
}

export function registerExportTools(server: McpServer, service: ProjectService, principal: McpPrincipal, origin: string) {
  if (!exportJobsEnabled()) return;
  const inputs = {
    project_id: projectIdSchema, format: z.enum(exportFormats),
    request_id: z.string().uuid().describe('Reuse this UUID for an identical export retry.'),
    scope: z.enum(['project', 'floor']).optional(), floor: z.string().min(1).max(100).optional(),
  };
  const annotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  async function enqueue({ project_id, format, floor, scope, request_id }: z.output<z.ZodObject<typeof inputs>>) {
    try {
      requireSigningKey();
      authorize(principal, 'projects:read', project_id);
      const { document } = await service.get(project_id);
      if (scope === 'project' && (floor || !['json', 'glb'].includes(format)))
        throw new McpToolError('invalid_input', 'Use floor scope for PNG, PDF and DXF, and omit floor for project scope.');
      if (floor && !document.projectFloorPlan.floors.some(item => item.id === floor))
        throw new McpToolError('not_found', 'Export floor unavailable.');
      const selectedFloor = scope === 'floor' ? floor ?? document.projectFloorPlan.activeFloorId : floor;
      const plan = await service.plan();
      const { data, error } = await adminClient().rpc('mcp_enqueue_export_v2', {
        p_owner: principal.userId, p_project: project_id, p_format: format, p_floor: selectedFloor ?? null,
        p_daily_quota: plan.id === 'free' ? 8 : 40,
        p_request: request_id, p_hash: payloadHash({ project_id, format, floor, scope }),
        p_revision: document.revision,
      });
      if (error?.message.includes('export_expired')) throw new McpToolError('export_expired', 'This export expired. Start a new export with a new request_id.');
      if (error?.message.includes('idempotency_mismatch')) throw new McpToolError('idempotency_mismatch', 'Export request_id was used with different arguments.');
      if (error?.message.includes('revision_conflict')) throw new McpToolError('revision_conflict', 'Project changed while preparing the export. Retry.');
      if (error?.message.includes('job_quota'))
        throw new McpToolError('job_quota', 'Export quota reached. Finish an active job or retry after the daily window.',
          { retryable: true, max_active_jobs: 3 });
      if (error) throw new McpToolError('unavailable', 'Could not enqueue the export.');
      after(async () => { await getJob({ job_id: data.job_id }); });
      return toolResult({ ...data, project_id, format, next: 'get_job' });
    } catch (error) { return toolFailure(error); }
  }
  server.registerTool('export_project', { description: 'Queue a saved-revision export. Poll get_job for a short-lived download URL.',
    inputSchema: inputs, annotations }, enqueue);
  server.registerTool('start_job', { description: 'Queue an export for background processing. Poll get_job for completion.',
    inputSchema: { ...inputs, kind: z.literal('export') }, annotations }, enqueue);
  const getJob = ({ job_id }: { job_id: string }) => advanceExportJob(job_id, service, principal, origin);
  server.registerTool('get_job', { description: 'Check export status and recover queued or interrupted work.',
    inputSchema: { job_id: z.string().uuid() }, annotations: { ...annotations, idempotentHint: true } }, getJob);
}

export async function advanceExportJob(job_id: string, service: ProjectService, principal: McpPrincipal, origin: string) {
  try {
    const key = requireSigningKey();
    const db = adminClient();
    const lookup = () => db.from('mcp_export_jobs').select('id,project_id,revision,format,floor_id,status,attempts,lease_until,error_code,expires_at,snapshot,project_name')
      .eq('id', job_id).eq('owner_id', principal.userId).gt('expires_at', new Date().toISOString()).maybeSingle();
    const found = await lookup();
    if (found.error) throw new McpToolError('unavailable', 'Could not read the export job.');
    if (!found.data) throw new McpToolError('not_found', 'Export job unavailable or expired.');
    let job = found.data;
    authorize(principal, 'projects:read', job.project_id);
    const project = await service.get(job.project_id);
    if (job.status === 'queued' || job.status === 'running') {
      const lease = randomUUID();
      const claim = await db.rpc('mcp_claim_export', { p_owner: principal.userId, p_job: job_id, p_lease: lease });
      if (claim.error) throw new McpToolError('unavailable', 'Could not claim the export job.');
      if (claim.data) {
        let update: Record<string, unknown>;
        try {
          let document = project.document;
          if (job.snapshot) {
            const raw = job.snapshot as { projectFloorPlan?: Parameters<typeof migrateToMultiFloor>[0]; floorPlanState?: Parameters<typeof migrateToMultiFloor>[0] };
            document = parseDocument({ ...job.snapshot, revision: job.revision,
              projectFloorPlan: migrateToMultiFloor(raw.projectFloorPlan ?? raw.floorPlanState!) });
          }
          if (document.revision !== job.revision) {
            const row = await service.revision(job.project_id, job.revision, true);
            if (!row?.snapshot) throw new McpToolError('revision_conflict', 'The requested revision is unavailable. Start a new export.');
            const { snapshot } = row;
            const raw = snapshot as typeof snapshot & { floorPlanState?: Parameters<typeof migrateToMultiFloor>[0] };
            document = parseDocument({ ...snapshot, revision: job.revision,
              projectFloorPlan: migrateToMultiFloor(raw.projectFloorPlan ?? raw.floorPlanState!) });
          }
          const bytes = await buildProjectExport(document, job.project_name ?? project.name, job.format as ExportFormat, job.floor_id ?? undefined);
          update = { status: 'completed', content: bytes.toString('base64') };
        } catch (cause) {
          update = { status: 'failed', error_code: cause instanceof McpToolError ? cause.code : 'export_failed' };
        }
        const committed = await db.from('mcp_export_jobs').update({ ...update, lease: null, lease_until: null })
          .eq('id', job_id).eq('owner_id', principal.userId).eq('lease', lease);
        if (committed.error) throw new McpToolError('unavailable', 'Could not save the export result.');
      } else if (job.attempts >= 3 && job.lease_until && Date.parse(job.lease_until) <= Date.now()) {
        await db.from('mcp_export_jobs').update({ status: 'failed', error_code: 'export_timeout' })
          .eq('id', job_id).eq('owner_id', principal.userId).eq('status', 'running').eq('attempts', job.attempts);
      }
      const refreshed = await lookup();
      if (refreshed.error || !refreshed.data) throw new McpToolError('unavailable', 'Could not refresh the export job.');
      job = refreshed.data;
    }
    const complete = job.status === 'completed';
    return toolResult({ job_id, project_id: job.project_id, revision: job.revision, format: job.format, status: job.status,
      progress: complete ? 100 : job.status === 'running' ? 50 : 0, expires_at: job.expires_at,
      ...(complete && exportDownload(origin, job_id, job.expires_at, key)),
      ...(job.status === 'failed' && { error_code: job.error_code }),
    });
  } catch (error) { return toolFailure(error); }
}
