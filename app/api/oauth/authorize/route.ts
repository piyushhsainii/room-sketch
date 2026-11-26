import { OAUTH_AUTHORIZE_PATH, OAUTH_ISSUER, connectorOAuthEnabled, oauthAvailable } from '@/mcp/oauth-metadata';

export function GET(request: Request) {
  if (!connectorOAuthEnabled() || !oauthAvailable(request)) return new Response(null, { status: 404 });
  const search = new URL(request.url).search;
  if (search.length > 4096) return new Response(null, { status: 400 });
  const target = new URL(OAUTH_AUTHORIZE_PATH, OAUTH_ISSUER);
  target.search = search;
  return new Response(null, { status: 302, headers: {
    Location: target.href, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
  } });
}
