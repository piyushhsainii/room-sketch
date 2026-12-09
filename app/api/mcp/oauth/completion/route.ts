import { createServerSupabaseClient } from '@/lib/supabase/server';
import { adminClient } from '@/mcp/auth';
import { oauthAvailable } from '@/mcp/oauth-metadata';

const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };

export async function GET(request: Request) {
  if (!oauthAvailable(request)) return new Response(null, { status: 404, headers });
  const id = new URL(request.url).searchParams.get('id');
  if (!id || !/^[A-Za-z0-9_-]{43}$/.test(id)) return new Response(null, { status: 400, headers });
  try {
    const { data: { user } } = await (await createServerSupabaseClient()).auth.getUser();
    if (!user) return new Response(null, { status: 401, headers });
    const { data, error } = await adminClient().from('mcp_oauth_completions')
      .select('completed_at').eq('id', id).eq('user_id', user.id)
      .gt('expires_at', new Date().toISOString()).maybeSingle();
    if (error) throw error;
    if (!data) return new Response(null, { status: 404, headers });
    return Response.json({ complete: Boolean(data.completed_at) }, { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
