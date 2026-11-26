import { createServerSupabaseClient } from '@/lib/supabase/server';
import { adminClient, allowedOrigin } from '@/mcp/auth';
import { catalogGapsEnabled } from '@/mcp/catalog-gaps';

export const runtime = 'nodejs';
export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!catalogGapsEnabled()) return new Response(null, { status: 404, headers });
  if (!request.headers.get('origin') || !allowedOrigin(request)) return new Response(null, { status: 403, headers });
  const { data: { user } } = await (await createServerSupabaseClient()).auth.getUser();
  if (!user) return new Response(null, { status: 401, headers });
  const body = await request.json().catch(() => null);
  if (typeof body?.opted_out !== 'boolean') return Response.json({ error: 'Provide opted_out as a boolean.' }, { status: 400, headers });
  const { error } = await adminClient().from('mcp_catalog_gap_preferences').upsert({ user_id: user.id, opted_out: body.opted_out });
  return Response.json(error ? { error: 'Could not save the preference.' } : { opted_out: body.opted_out }, { status: error ? 503 : 200, headers });
}
