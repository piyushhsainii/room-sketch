import { OPTIONS as oauthOptions, POST as oauthPost } from '@/app/api/mcp/oauth/[action]/route';
import { connectorOAuthEnabled } from '@/mcp/oauth-metadata';

export const runtime = 'nodejs';

const publicActions = new Set(['register', 'token', 'revoke']);

export function OPTIONS(request: Request) {
  return connectorOAuthEnabled() ? oauthOptions(request) : new Response(null, { status: 404 });
}

export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  if (!connectorOAuthEnabled() || !publicActions.has(action)) return new Response(null, { status: 404 });
  return oauthPost(request, context);
}
