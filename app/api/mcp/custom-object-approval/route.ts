import { z } from 'zod';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { customObjectsEnabled, proposalIdSchema } from '@/mcp/custom-object-spec';
import { reviewCustomProposal } from '@/mcp/custom-object-tools';
import { McpToolError } from '@/mcp/errors';
import { readOAuthBody } from '@/mcp/oauth';
import { requestOrigin } from '@/mcp/origin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const input = z.object({ proposal_id: proposalIdSchema, decision: z.enum(['review', 'approve']) }).strict();
const headers = { 'Cache-Control': 'no-store' };

export async function POST(request: Request) {
  if (process.env.MCP_ENABLED !== 'true' || !customObjectsEnabled())
    return Response.json({ error: 'Custom object approvals are unavailable.' }, { status: 503, headers });
  if (request.headers.get('origin') !== requestOrigin(request))
    return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers });
  const parsed = input.safeParse(await readOAuthBody(request, 'application/json'));
  if (!parsed.success) return Response.json({ error: 'This custom-object proposal is invalid.' }, { status: 400, headers });
  try {
    const { data: { user } } = await (await createServerSupabaseClient()).auth.getUser();
    if (!user) return Response.json({ error: 'Sign in to review this object.' }, { status: 401, headers });
    return Response.json(await reviewCustomProposal(user.id, parsed.data.proposal_id, parsed.data.decision === 'approve'), { headers });
  } catch (error) {
    if (error instanceof McpToolError) {
      const status = error.code === 'not_found' ? 404 : error.code === 'unavailable' ? 503 : 400;
      return Response.json({ error: error.message }, { status, headers });
    }
    return Response.json({ error: 'Unable to review this custom object.' }, { status: 503, headers });
  }
}
