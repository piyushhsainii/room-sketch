import { PUBLIC_MCP_ENDPOINT } from './public-endpoint';
import { requestOrigin } from './origin';

export const OAUTH_SCOPES = ['projects:read', 'projects:write'];
export const OAUTH_ISSUER = new URL(PUBLIC_MCP_ENDPOINT).origin;
export const OAUTH_AUTHORIZE_PATH = '/mcp/authorize';
export const OAUTH_API_PATH = '/api/mcp/oauth';
export const OAUTH_PUBLIC_API_PATH = '/api/oauth';
export const OAUTH_RESOURCE_METADATA_PATH = '/.well-known/oauth-protected-resource';
export const OAUTH_ACCESS_SECONDS = 30 * 86400;
export const OAUTH_ROTATING_ACCESS_SECONDS = 3600;

export function connectorOAuthEnabled() {
  return process.env.MCP_CONNECTOR_OAUTH === 'true' ||
    (process.env.MCP_CONNECTOR_OAUTH !== 'false' && process.env.NODE_ENV === 'development');
}

export function isOAuthOrigin(request: Request) {
  const incoming = new URL(requestOrigin(request));
  const issuer = new URL(OAUTH_ISSUER);
  if (incoming.host !== issuer.host) return false;
  return incoming.protocol === issuer.protocol ||
    (issuer.protocol === 'https:' && request.headers.get('x-forwarded-proto') === 'https');
}

export function oauthAvailable(request: Request) {
  return process.env.MCP_ENABLED === 'true' && isOAuthOrigin(request);
}

export function resourceMetadata() {
  return {
    resource: PUBLIC_MCP_ENDPOINT,
    authorization_servers: [OAUTH_ISSUER],
    bearer_methods_supported: ['header'],
    scopes_supported: OAUTH_SCOPES,
    resource_name: 'RoomSketch',
  };
}

export function authorizationMetadata() {
  const connectors = connectorOAuthEnabled();
  const apiPath = connectors ? OAUTH_PUBLIC_API_PATH : OAUTH_API_PATH;
  return {
    issuer: OAUTH_ISSUER,
    authorization_endpoint: OAUTH_ISSUER + (connectors ? apiPath + '/authorize' : OAUTH_AUTHORIZE_PATH),
    token_endpoint: OAUTH_ISSUER + apiPath + '/token',
    registration_endpoint: OAUTH_ISSUER + apiPath + '/register',
    revocation_endpoint: OAUTH_ISSUER + apiPath + '/revoke',
    response_types_supported: ['code'],
    grant_types_supported: connectors ? ['authorization_code', 'refresh_token'] : ['authorization_code'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: OAUTH_SCOPES,
    ...(connectors && { client_id_metadata_document_supported: true, authorization_response_iss_parameter_supported: true }),
  };
}

export function oauthChallenge() {
  const path = connectorOAuthEnabled() ? '' : new URL(PUBLIC_MCP_ENDPOINT).pathname;
  return `Bearer realm="RoomSketch MCP", resource_metadata="${OAUTH_ISSUER}${OAUTH_RESOURCE_METADATA_PATH}${path}"`;
}

export function discoveryResponse(request: Request, metadata: object) {
  if (!oauthAvailable(request)) return new Response(null, { status: 404 });
  return Response.json(metadata, {
    headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' },
  });
}
