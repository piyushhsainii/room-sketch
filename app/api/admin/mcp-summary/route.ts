import { requireAdmin } from '@/lib/emails/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { adminClient } from '@/mcp/auth';
import { mutationAuditEnabled } from '@/mcp/mutation-audit';

export const runtime = 'nodejs';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  if (!mutationAuditEnabled()) return new Response(null, { status: 404, headers });
  try {
    const { data: { user } } = await (await createServerSupabaseClient()).auth.getUser();
    const blocked = requireAdmin(user?.email);
    if (blocked) {
      blocked.headers.set('Cache-Control', headers['Cache-Control']);
      return blocked;
    }

    const rawDays = new URL(request.url).searchParams.get('days') ?? '7';
    const days = Number(rawDays);
    if (!/^\d{1,2}$/.test(rawDays) || days < 1 || days > 30) {
      return Response.json({ error: 'days must be an integer between 1 and 30.' }, { status: 400, headers });
    }
    const { data, error } = await adminClient().rpc('mcp_mutation_summary', { p_days: days });
    if (error) throw error;
    return Response.json({ days, tools: data }, { headers });
  } catch {
    return Response.json({ error: 'MCP mutation summary is unavailable.' }, { status: 503, headers });
  }
}
