import { requireAdmin } from '@/lib/emails/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { adminClient } from '@/mcp/auth';
import { catalogGapsEnabled } from '@/mcp/catalog-gaps';

export const runtime = 'nodejs';
export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!catalogGapsEnabled()) return new Response(null, { status: 404, headers });
  const { data: { user } } = await (await createServerSupabaseClient()).auth.getUser();
  const denied = requireAdmin(user?.email);
  if (denied) return denied;
  const days = Number(new URL(request.url).searchParams.get('days') ?? '30');
  if (!Number.isInteger(days) || days < 1 || days > 90) return Response.json({ error: 'Use 1 to 90 days.' }, { status: 400, headers });
  const { data, error } = await adminClient().rpc('mcp_catalog_gap_summary', { p_days: days });
  if (error) return Response.json({ error: 'Catalog gap report unavailable.' }, { status: 503, headers });
  return Response.json({ days, gaps: (data ?? []).map((gap: { candidate_ids: string[] }) => ({ ...gap,
    suggestion: gap.candidate_ids.length ? 'Review variants and aliases for these catalog IDs.' : 'Review grouped demand through an opt-in catalog request.',
  })) }, { headers });
}
