jest.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) },
  })),
}));

jest.mock('../auth', () => ({
  ...jest.requireActual('../auth'),
  adminClient: jest.fn(),
}));

import { GET as getAuthorizationMetadata } from '@/app/.well-known/oauth-authorization-server/route';
import { GET as getResourceMetadata } from '@/app/.well-known/oauth-protected-resource/[[...resource]]/route';
import { POST } from '@/app/api/mcp/oauth/[action]/route';
import { POST as postPublicOAuth } from '@/app/api/oauth/[action]/route';
import { GET as startAuthorization } from '@/app/api/oauth/authorize/route';
import { adminClient, hashToken } from '../auth';
import { connectorRedirectAllowed, pkceChallenge } from '../oauth';
import { OAUTH_API_PATH, OAUTH_ISSUER, OAUTH_PUBLIC_API_PATH, OAUTH_RESOURCE_METADATA_PATH, connectorOAuthEnabled, oauthChallenge } from '../oauth-metadata';
import { PUBLIC_MCP_ENDPOINT } from '../public-endpoint';

const callback = 'http://127.0.0.1:32042/callback';
const verifier = 'v'.repeat(43);

function post(action: string, body: URLSearchParams | string, origin?: string) {
  const headers: Record<string, string> = {
    'Content-Type': typeof body === 'string' ? 'application/json' : 'application/x-www-form-urlencoded',
  };
  if (origin) headers.Origin = origin;
  return POST(new Request(OAUTH_ISSUER + OAUTH_API_PATH + '/' + action, { method: 'POST', body, headers }),
    { params: Promise.resolve({ action }) });
}

beforeEach(() => {
  process.env.MCP_ENABLED = 'true';
  process.env.MCP_OAUTH_SIGNING_KEY = 'isolated-test-key';
  process.env.MCP_CONNECTOR_OAUTH = 'false';
  jest.clearAllMocks();
});

test('refresh support defaults on and can be explicitly disabled for legacy deployments', () => {
  delete process.env.MCP_CONNECTOR_OAUTH;
  expect(connectorOAuthEnabled()).toBe(true);
  process.env.MCP_CONNECTOR_OAUTH = 'false';
  expect(connectorOAuthEnabled()).toBe(false);
});

test('clients can discover OAuth and exchange a browser-approved code', async () => {
  const pathname = new URL(PUBLIC_MCP_ENDPOINT).pathname;
  const resource = await getResourceMetadata(new Request(OAUTH_ISSUER + OAUTH_RESOURCE_METADATA_PATH + pathname),
    { params: Promise.resolve({ resource: pathname.slice(1).split('/') }) });
  expect(await resource.json()).toMatchObject({ resource: PUBLIC_MCP_ENDPOINT, authorization_servers: [OAUTH_ISSUER] });
  const metadata = getAuthorizationMetadata(new Request(OAUTH_ISSUER + '/.well-known/oauth-authorization-server'));
  expect(await metadata.json()).toMatchObject({
    registration_endpoint: OAUTH_ISSUER + OAUTH_API_PATH + '/register',
    code_challenge_methods_supported: ['S256'],
  });

  const registration = await post('register', JSON.stringify({
    redirect_uris: [callback], client_name: 'Codex', token_endpoint_auth_method: 'none',
  }));
  expect(registration.status).toBe(201);
  const { client_id: clientId } = await registration.json();
  const grants = {
    select: () => ({ eq: () => ({ is: () => ({ gt: async () => ({ count: 0 }) }) }) }),
    insert: jest.fn(async () => ({ error: null })),
    delete: () => ({ lt: async () => ({ error: null }) }),
  };
  const exchange = jest.fn(async () => ({ data: { scopes: ['projects:read'] }, error: null }));
  jest.mocked(adminClient).mockReturnValue({ from: () => grants, rpc: exchange } as unknown as ReturnType<typeof adminClient>);
  const approval = new URLSearchParams({
    client_id: clientId, redirect_uri: callback, response_type: 'code', state: 'from-client',
    code_challenge: pkceChallenge(verifier), code_challenge_method: 'S256', scope: 'projects:read', decision: 'allow',
  });
  expect((await post('consent', approval, 'https://other.example')).status).toBe(403);
  const unregistered = new URLSearchParams(approval);
  unregistered.set('redirect_uri', 'http://localhost:32042/callback');
  expect((await post('consent', unregistered, OAUTH_ISSUER)).status).toBe(400);
  expect(grants.insert).not.toHaveBeenCalled();

  const approved = await post('consent', approval, OAUTH_ISSUER);
  expect(approved.status).toBe(303);
  const target = new URL(approved.headers.get('Location')!);
  expect(target.href).toContain(callback + '?');
  expect(target.searchParams.get('state')).toBe('from-client');
  const code = target.searchParams.get('code')!;
  expect(grants.insert).toHaveBeenCalledWith(expect.objectContaining({ code_hash: hashToken(code), user_id: 'owner' }));
  const issued = await post('token', new URLSearchParams({
    client_id: clientId, redirect_uri: callback, code, code_verifier: verifier, grant_type: 'authorization_code',
  }));
  expect(issued.status).toBe(200);
  const response = await issued.json();
  expect(response).toMatchObject({ token_type: 'Bearer', scope: 'projects:read' });
  expect(exchange).toHaveBeenCalledWith('mcp_exchange_code', expect.objectContaining({
    p_challenge: pkceChallenge(verifier), p_resource: PUBLIC_MCP_ENDPOINT, p_token_hash: hashToken(response.access_token),
  }));
});

test('registration rejects callbacks that can send the code to another host', async () => {
  const result = await post('register', JSON.stringify({ redirect_uris: ['https://example.test/callback'] }));
  expect(result.status).toBe(400);
});

test('OAuth discovery accepts the canonical host behind an HTTPS proxy', async () => {
  if (new URL(OAUTH_ISSUER).protocol !== 'https:') return;
  const path = '/.well-known/oauth-authorization-server';
  const proxyRequest = (host: string) => new Request('http://localhost:3000' + path, {
    headers: { Host: host, 'X-Forwarded-Proto': 'https' },
  });
  expect(getAuthorizationMetadata(proxyRequest(new URL(OAUTH_ISSUER).host)).status).toBe(200);
  expect(getAuthorizationMetadata(proxyRequest('preview.example')).status).toBe(404);
});

test('connector OAuth advertises public registration, refresh and issuer and names the authorize route', async () => {
  process.env.MCP_CONNECTOR_OAUTH = 'true';
  const response = getAuthorizationMetadata(new Request(OAUTH_ISSUER + '/.well-known/oauth-authorization-server'));
  const metadata = await response.json();
  expect(metadata).toMatchObject({
    authorization_endpoint: OAUTH_ISSUER + '/api/oauth/authorize',
    grant_types_supported: ['authorization_code', 'refresh_token'],
    client_id_metadata_document_supported: true, authorization_response_iss_parameter_supported: true,
  });
  expect(oauthChallenge()).toContain(`resource_metadata="${OAUTH_ISSUER}${OAUTH_RESOURCE_METADATA_PATH}"`);
  const request = new Request(metadata.authorization_endpoint + '?state=example');
  const next = startAuthorization(request);
  expect(next.status).toBe(302);
  expect(next.headers.get('Location')).toBe(OAUTH_ISSUER + '/mcp/authorize?state=example');
});

test.each([
  ['https://claude.ai/api/mcp/auth_callback', true],
  ['https://claude.com/api/mcp/auth_callback', true],
  ['https://claude.ai/api/mcp/auth_callback/extra', false],
  ['https://chatgpt.com/connector_platform_oauth_redirect', true],
  ['https://chatgpt.com/connector/oauth/abc-_1', true],
  ['https://chatgpt.com/connector/oauth/abc?extra=1', false],
  ['https://chatgpt.com.example.org/connector/oauth/abc', false],
  ['http://127.0.0.1:8080/oauth/callback', true],
  ['http://localhost:5001/oauth/callback', true],
  ['https://localhost:5001/oauth/callback', false],
  ['https://example.com/callback', false],
])('redirect allowlist checks %s', (uri, allowed) => {
  expect(connectorRedirectAllowed(uri)).toBe(allowed);
});

test('registration and refresh use durable storage and hashed credentials', async () => {
  process.env.MCP_CONNECTOR_OAUTH = 'true';
  const callback = 'https://claude.ai/api/mcp/auth_callback';
  const rpc = jest.fn(async (name: string) => ({ data: name === 'mcp_register_oauth_client' ? true : { scopes: ['projects:read'] }, error: null }));
  const insert = jest.fn(async () => ({ error: null }));
  const client = { client_name: 'Claude', redirect_uris: [callback] };
  jest.mocked(adminClient).mockReturnValue({
    rpc, from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: client }) }) }),
      insert, delete: () => ({ lt: async () => ({ error: null }) }),
    }),
  } as unknown as ReturnType<typeof adminClient>);
  const registrationRequest = () => new Request(OAUTH_ISSUER + OAUTH_PUBLIC_API_PATH + '/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(client),
  });
  const registered = await postPublicOAuth(registrationRequest(), { params: Promise.resolve({ action: 'register' }) });
  expect(registered.status).toBe(201);
  const { client_id: clientId } = await registered.json();
  expect(rpc).toHaveBeenCalledWith('mcp_register_oauth_client', expect.objectContaining({ p_id: clientId, p_redirects: [callback] }));
  rpc.mockImplementationOnce(async () => ({ data: false, error: null }));
  const limited = await postPublicOAuth(registrationRequest(), { params: Promise.resolve({ action: 'register' }) });
  expect(limited.status).toBe(429);
  expect(limited.headers.get('Retry-After')).toBe('300');

  const consent = await post('consent', new URLSearchParams({
    client_id: clientId, redirect_uri: callback, response_type: 'code', state: 'valid-state',
    code_challenge: pkceChallenge(verifier), code_challenge_method: 'S256', scope: 'projects:read', decision: 'allow',
    resource: PUBLIC_MCP_ENDPOINT,
  }), OAUTH_ISSUER);
  expect(consent.status).toBe(303);
  const location = new URL(consent.headers.get('Location')!);
  expect(location.searchParams.get('iss')).toBe(OAUTH_ISSUER);
  expect(location.searchParams.get('state')).toBe('valid-state');
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ name: 'Claude' }));

  const code = location.searchParams.get('code')!;
  const params = new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, code,
    redirect_uri: callback, code_verifier: verifier, resource: PUBLIC_MCP_ENDPOINT });
  const response = await post('token', params);
  expect(response.status).toBe(200);
  const issued = await response.json();
  expect(issued.expires_in).toBe(3600);
  expect(rpc).toHaveBeenCalledWith('mcp_exchange_connector_code', expect.objectContaining({
    p_token_hash: hashToken(issued.access_token), p_refresh_hash: hashToken(issued.refresh_token),
  }));

  const refresh = await post('token', new URLSearchParams({
    grant_type: 'refresh_token', client_id: clientId, refresh_token: issued.refresh_token, resource: PUBLIC_MCP_ENDPOINT,
  }));
  expect(refresh.status).toBe(200);
  const renewed = await refresh.json();
  expect(renewed.refresh_token).not.toBe(issued.refresh_token);
  const retried = await post('token', new URLSearchParams({
    grant_type: 'refresh_token', client_id: clientId, refresh_token: issued.refresh_token, resource: PUBLIC_MCP_ENDPOINT,
  }));
  const retriedTokens = await retried.json();
  expect(retriedTokens.access_token).toBe(renewed.access_token);
  expect(retriedTokens.refresh_token).toBe(renewed.refresh_token);
  expect(rpc).toHaveBeenCalledWith('mcp_rotate_oauth_refresh', expect.objectContaining({
    p_refresh_hash: hashToken(issued.refresh_token), p_new_refresh_hash: hashToken(renewed.refresh_token),
  }));
  params.set('resource', OAUTH_ISSUER + '/other');
  expect((await post('token', params)).status).toBe(400);
});
