import { z } from 'zod';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { checkpointFromRow, liveCheckpointsEnabled, type CheckpointRow } from '@/lib/live-agent/checkpoints.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' };
export async function GET(request: Request, context: { params: Promise<{ runId: string }> }) {
  if (!liveCheckpointsEnabled()) return Response.json({ error: 'Draft viewer disabled.' }, { status: 404, headers });
  const { runId } = await context.params;
  const query = z.object({ runId: z.string().uuid(), after: z.coerce.number().int().nonnegative().max(2147483647) })
    .safeParse({ runId, after: new URL(request.url).searchParams.get('after') ?? 0 });
  if (!query.success) return Response.json({ error: 'Invalid checkpoint query.' }, { status: 400, headers });
  try {
    const db = await createServerSupabaseClient();
    const { data: { user }, error: authError } = await db.auth.getUser();
    if (authError) throw authError;
    if (!user) return Response.json({ error: 'Sign in to view this draft.' }, { status: 401, headers });
    const { data: run, error: runError } = await db.from('agent_runs').select('id,checkpoint_version')
      .eq('id', runId).eq('owner_id', user.id).gt('expires_at', new Date().toISOString()).maybeSingle();
    if (runError) throw runError;
    if (!run) return Response.json({ error: 'Draft unavailable.' }, { status: 404, headers });
    if (run.checkpoint_version <= query.data.after) return Response.json({ checkpoint: null, version: run.checkpoint_version }, { headers });
    const { data, error } = await db.from('agent_run_checkpoints')
      .select('run_id,version,sequence,document,affected_entity_ids,created_at')
      .eq('run_id', runId).gt('expires_at', new Date().toISOString()).order('version', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    const checkpoint = data ? checkpointFromRow(data as CheckpointRow) : null;
    return Response.json({ checkpoint, version: checkpoint?.version ?? 0 }, { headers });
  } catch {
    return Response.json({ error: 'Could not load this draft.' }, { status: 503, headers });
  }
}
