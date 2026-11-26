import { z } from 'zod';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { renderPreview } from '@/mcp/preview';
import { historyEnabled } from '@/mcp/revisions';
import { ProjectService } from '@/mcp/service';
import { migrateToMultiFloor } from '@/components/workspace/lib/migrateToMultiFloor';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = z.object({
    project_id: z.string().uuid(),
    mode: z.enum(['latest', 'history', 'preview']).default('latest'),
    base: z.union([z.string().uuid(), z.literal('legacy')]).optional(),
    revision: z.union([z.string().uuid(), z.literal('legacy')]).optional(),
    cursor: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  }).safeParse(Object.fromEntries(params));
  if (!query.success) return Response.json({ error: 'Invalid revision query.' }, { status: 400 });
  const { project_id: id, mode, base, revision, cursor } = query.data;
  const db = await createServerSupabaseClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return Response.json({ error: 'Sign in to view project history.' }, { status: 401 });
  const { data: project, error } = await db.from('projects')
    .select('revision:floorplan_editor_state->>revision,updated_at')
    .eq('id', id).eq('user_id', user.id).maybeSingle();
  if (error) return Response.json({ error: 'Could not check the saved revision.' }, { status: 500 });
  if (!project) return Response.json({ error: 'Project unavailable.' }, { status: 404 });
  const current = project.revision ?? null;
  if (!historyEnabled()) {
    return mode === 'latest' ? Response.json({ revision: current, updated_at: project.updated_at, history_available: false })
      : Response.json({ error: 'Version history is disabled.' }, { status: 404 });
  }
  const service = new ProjectService({ userId: user.id, tokenId: '', projectIds: [id], scopes: ['projects:read'] });
  try {
    if (mode === 'history') return Response.json(await service.history(id, 10, cursor));
    if (mode === 'preview') {
      if (revision === undefined) return Response.json({ error: 'Missing revision.' }, { status: 400 });
      const row = await service.revision(id, revision === 'legacy' ? null : revision, true);
      if (!row?.snapshot) return Response.json({ error: 'Revision unavailable.' }, { status: 404 });
      const { snapshot, ...metadata } = row;
      const raw = snapshot as typeof snapshot & { floorPlanState?: Parameters<typeof migrateToMultiFloor>[0] };
      const plan = migrateToMultiFloor(raw.projectFloorPlan ?? raw.floorPlanState!);
      const floor = plan.floors.find(candidate => candidate.id === plan.activeFloorId) ?? plan.floors[0];
      return Response.json({ ...metadata, svg: renderPreview({ ...snapshot, projectFloorPlan: plan }, floor.id), floor: floor.label });
    }
    const latest = await service.revision(id, current);
    const changes = base === undefined ? undefined : await service.changesSince(id, base === 'legacy' ? null : base, current);
    return Response.json({ revision: current, updated_at: project.updated_at, history_available: true,
      source: latest?.source ?? null, changes });
  } catch {
    return Response.json({ error: 'Could not load project history.' }, { status: 500 });
  }
}
