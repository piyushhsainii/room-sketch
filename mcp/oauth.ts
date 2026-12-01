import 'server-only';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { OAUTH_ISSUER, OAUTH_SCOPES, connectorOAuthEnabled } from './oauth-metadata';
import { PUBLIC_MCP_ENDPOINT } from './public-endpoint';

const pkce = /^[A-Za-z0-9_-]{43}$/;
const verifier = /^[A-Za-z0-9._~-]{43,128}$/;
const clientIdPattern = /^[A-Za-z0-9_-]{1,2500}\.[A-Za-z0-9_-]{43}$/;
export const durableClientId = /^rsmcp_client_[A-Za-z0-9_-]{43}$/;
export const refreshTokenPattern = /^rsmcp_refresh_[A-Za-z0-9_-]{43}$/;
const connectorCallbacks = new Set([
  'https://claude.ai/api/mcp/auth_callback',
  'https://claude.com/api/mcp/auth_callback',
  'https://chatgpt.com/connector_platform_oauth_redirect',
]);

function loopbackRedirect(value: string, requirePort: boolean) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      (!requirePort || Boolean(url.port)) && !url.username && !url.password && !value.includes('#') &&
      !url.search && url.href === value;
  } catch { return false; }
}

const legacyRedirect = z.string().max(512).refine(value => loopbackRedirect(value, true));

export function connectorRedirectAllowed(value: string) {
  if (legacyRedirect.safeParse(value).success) return true;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.href !== value || value.includes('#')) return false;
    return connectorCallbacks.has(value) || /^https:\/\/chatgpt\.com\/connector\/oauth\/[\w-]{1,128}$/.test(value) ||
      (process.env.MCP_OAUTH_REDIRECT_URIS ?? '').split(',').some(entry => entry.trim() === value);
  } catch { return false; }
}

export function clientMetadataUrl(id: string) {
  if (id.length > 512 || id.includes('#')) return null;
  try {
    const url = new URL(id);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.search && url.pathname !== '/' && url.href === id ? url : null;
  } catch { return null; }
}

const redirectUri = z.string().max(512).refine(value => connectorOAuthEnabled()
  ? connectorRedirectAllowed(value) : legacyRedirect.safeParse(value).success);
const clientId = z.string().max(2600).refine(id => clientIdPattern.test(id) ||
  (connectorOAuthEnabled() && (durableClientId.test(id) || clientMetadataUrl(id) !== null)));

export const clientSchema = z.object({
  redirect_uris: z.array(z.string().max(512).refine(value => redirectUri.safeParse(value).success ||
    (connectorOAuthEnabled() && loopbackRedirect(value, false)))).min(1).max(10),
  client_name: z.string().trim().min(1).max(80).optional(),
});

export function matchesClientRedirect(allowed: string[], requested: string) {
  if (allowed.includes(requested)) return true;
  if (!connectorOAuthEnabled() || !loopbackRedirect(requested, true)) return false;
  // RFC 8252 permits the native client to choose an ephemeral loopback port.
  const withoutPort = new URL(requested);
  withoutPort.port = '';
  return allowed.includes(withoutPort.href);
}

export const registrationSchema = clientSchema.extend({
  token_endpoint_auth_method: z.literal('none').optional(),
  grant_types: z.array(z.enum(['authorization_code', 'refresh_token'])).min(1).max(2)
    .refine(types => types.includes('authorization_code')).optional(),
  response_types: z.array(z.literal('code')).length(1).optional(),
}).refine(input => connectorOAuthEnabled() || input.redirect_uris.length <= 3);

const audience = z.literal(PUBLIC_MCP_ENDPOINT).optional();
export const authorizationSchema = z.object({
  client_id: clientId,
  redirect_uri: redirectUri,
  response_type: z.literal('code'),
  state: z.string().min(1).max(256).optional(),
  code_challenge: z.string().regex(pkce),
  code_challenge_method: z.literal('S256'),
  scope: z.string().max(80).optional(),
  resource: audience,
});

export const exchangeSchema = z.object({
  grant_type: z.literal('authorization_code'),
  client_id: clientId,
  redirect_uri: redirectUri,
  code: z.string().regex(pkce),
  code_verifier: z.string().regex(verifier),
  resource: audience,
});

export const revocationSchema = z.object({
  client_id: clientId,
  token: z.string().min(1).max(256),
});

export const refreshSchema = z.object({
  grant_type: z.literal('refresh_token'),
  client_id: clientId,
  refresh_token: z.string().regex(refreshTokenPattern),
  resource: audience,
});

function signRegistration(payload: string) {
  const key = process.env.MCP_OAUTH_SIGNING_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('MCP OAuth signing is unavailable.');
  return createHmac('sha256', key).update(`roomsketch-mcp-dcr:v1:${PUBLIC_MCP_ENDPOINT}:${payload}`).digest();
}

/** The same refresh request must produce the same replacement on every instance.
 * This lets storage accept a short retry without storing plaintext credentials.
 */
export function refreshCredentials(clientId: string, refreshToken: string) {
  const key = process.env.MCP_OAUTH_SIGNING_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('MCP OAuth signing is unavailable.');
  const derive = (kind: string) => createHmac('sha256', key)
    .update(JSON.stringify(['roomsketch-mcp-refresh:v1', PUBLIC_MCP_ENDPOINT, clientId, refreshToken, kind]))
    .digest('base64url');
  return { accessToken: `rsmcp_${derive('access')}`, refreshToken: `rsmcp_refresh_${derive('refresh')}` };
}

export function registerClient(client: z.infer<typeof clientSchema>) {
  const payload = Buffer.from(JSON.stringify(clientSchema.parse(client))).toString('base64url');
  return `${payload}.${signRegistration(payload).toString('base64url')}`;
}

export function registeredClient(id: string) {
  if (!clientIdPattern.test(id)) return null;
  const [payload, signature] = id.split('.');
  const signatureBytes = Buffer.from(signature, 'base64url');
  if (signatureBytes.toString('base64url') !== signature ||
      !timingSafeEqual(signatureBytes, signRegistration(payload))) return null;
  try {
    const result = clientSchema.safeParse(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')));
    return result.success ? result.data : null;
  } catch { return null; }
}

export async function authorizeRequest(params: Record<string, unknown>, resolveClient: (id: string) => Promise<z.infer<typeof clientSchema> | null>) {
  const result = authorizationSchema.safeParse(params);
  if (!result.success) return null;
  const input = result.data;
  const scopes = input.scope ? [...new Set(input.scope.trim().split(/ +/))] : OAUTH_SCOPES;
  if (scopes.some(scope => !OAUTH_SCOPES.includes(scope)) || !scopes.includes('projects:read')) return null;
  const client = await resolveClient(input.client_id);
  if (!client || !matchesClientRedirect(client.redirect_uris, input.redirect_uri)) return null;
  return { input, scopes, client };
}

export function oauthRedirect(input: z.infer<typeof authorizationSchema>, result: { code: string } | { error: string }) {
  const target = new URL(input.redirect_uri);
  for (const [key, value] of Object.entries(result)) target.searchParams.set(key, value);
  if (input.state) target.searchParams.set('state', input.state);
  if (connectorOAuthEnabled()) target.searchParams.set('iss', OAUTH_ISSUER);
  return target;
}

export function newAuthorizationCode() { return randomBytes(32).toString('base64url'); }
export function pkceChallenge(codeVerifier: string) { return createHash('sha256').update(codeVerifier).digest('base64url'); }

export function uniqueParams(entries: Iterable<[string, string]>) {
  const result: Record<string, string> = Object.create(null);
  for (const [key, value] of entries) {
    if (key in result) return null;
    result[key] = value;
  }
  return result;
}

export function readOAuthBody(request: Request, type: 'application/json'): Promise<unknown>;
export function readOAuthBody(request: Request, type: 'application/x-www-form-urlencoded'): Promise<Record<string, string> | null>;
export async function readOAuthBody(request: Request, type: string): Promise<unknown> {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== type || !request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16 * 1024) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const body = Buffer.concat(chunks).toString('utf8');
    return type === 'application/json' ? JSON.parse(body) : uniqueParams(new URLSearchParams(body));
  } catch { return null; }
  finally { reader.releaseLock(); }
}
