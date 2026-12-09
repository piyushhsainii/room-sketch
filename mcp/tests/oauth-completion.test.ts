jest.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
}));
jest.mock('../auth', () => ({ ...jest.requireActual('../auth'), adminClient: jest.fn() }));

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { GET } from '@/app/api/mcp/oauth/completion/route';
import { POST } from '@/app/api/mcp/oauth/[action]/route';
import { adminClient, hashToken } from '../auth';
import { OAUTH_ISSUER, OAUTH_API_PATH } from '../oauth-metadata';
import { pkceChallenge, registerClient } from '../oauth';

const id = 'r'.repeat(43);
const callback = 'http://127.0.0.1:49538/callback';
const verifier = 'v'.repeat(43);

beforeEach(() => {
  jest.resetAllMocks();
  process.env.MCP_ENABLED = 'true';
  process.env.MCP_CONNECTOR_OAUTH = 'false';
  process.env.MCP_OAUTH_SIGNING_KEY = 'completion-tests';
  jest.mocked(createServerSupabaseClient).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) },
  } as unknown as Awaited<ReturnType<typeof createServerSupabaseClient>>);
});

test.each([null, '2026-12-02T10:00:00Z'])('status reveals only whether the current user receipt completed (%s)', async completed_at => {
  const query = {
    select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), gt: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn(async () => ({ data: { completed_at }, error: null })),
  };
  jest.mocked(adminClient).mockReturnValue({ from: () => query } as unknown as ReturnType<typeof adminClient>);
  const response = await GET(new Request(`${OAUTH_ISSUER}${OAUTH_API_PATH}/completion?id=${id}`));
  expect(await response.json()).toEqual({ complete: Boolean(completed_at) });
  expect(query.eq).toHaveBeenCalledWith('id', id);
  expect(query.eq).toHaveBeenCalledWith('user_id', 'owner');
  expect(query.gt).toHaveBeenCalledWith('expires_at', expect.any(String));
  expect(response.headers.get('cache-control')).toBe('no-store');
});

test('status rejects missing authentication and malformed receipts', async () => {
  expect((await GET(new Request(`${OAUTH_ISSUER}${OAUTH_API_PATH}/completion?id=invalid`))).status).toBe(400);
  jest.mocked(createServerSupabaseClient).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: null } }) },
  } as unknown as Awaited<ReturnType<typeof createServerSupabaseClient>>);
  expect((await GET(new Request(`${OAUTH_ISSUER}${OAUTH_API_PATH}/completion?id=${id}`))).status).toBe(401);
  expect(adminClient).not.toHaveBeenCalled();
});

test('native browser consent returns an owner-bound receipt and preserves the exact client callback', async () => {
  const clientId = registerClient({ redirect_uris: [callback], client_name: 'Codex' });
  const insert = jest.fn(async () => ({ error: null }));
  const db = {
    select: () => ({ eq: () => ({ is: () => ({ gt: async () => ({ count: 0 }) }) }) }),
    insert, delete: () => ({ lt: async () => ({ error: null }) }),
  };
  jest.mocked(adminClient).mockReturnValue({ from: () => db } as unknown as ReturnType<typeof adminClient>);
  const response = await POST(new Request(`${OAUTH_ISSUER}${OAUTH_API_PATH}/consent`, {
    method: 'POST', headers: { Origin: OAUTH_ISSUER, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, redirect_uri: callback, response_type: 'code',
      state: 'original-state', code_challenge: pkceChallenge(verifier), code_challenge_method: 'S256',
      scope: 'projects:read', decision: 'allow', completion: 'true' }),
  }), { params: Promise.resolve({ action: 'consent' }) });
  expect(response.status).toBe(200);
  const result = await response.json();
  const target = new URL(result.callback);
  expect(target.origin + target.pathname).toBe(callback);
  expect(target.searchParams.get('state')).toBe('original-state');
  expect(result.completionId).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(insert).toHaveBeenCalledWith({ id: result.completionId, code_hash: hashToken(target.searchParams.get('code')!), user_id: 'owner' });
  expect(result).not.toHaveProperty('access_token');
});

test.each([null, { limited: true }, { scopes: ['projects:read'] }])('completion is marked only for a successful token exchange (%j)', async data => {
  const clientId = registerClient({ redirect_uris: [callback] });
  const eq = jest.fn(async () => ({ error: null }));
  const update = jest.fn(() => ({ eq }));
  jest.mocked(adminClient).mockReturnValue({
    rpc: async () => ({ data, error: null }), from: () => ({ update }),
  } as unknown as ReturnType<typeof adminClient>);
  const response = await POST(new Request(`${OAUTH_ISSUER}${OAUTH_API_PATH}/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId,
      redirect_uri: callback, code: 'c'.repeat(43), code_verifier: verifier }),
  }), { params: Promise.resolve({ action: 'token' }) });
  if (data && !('limited' in data)) {
    expect(response.status).toBe(200);
    expect(eq).toHaveBeenCalledWith('code_hash', hashToken('c'.repeat(43)));
  } else {
    expect(response.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  }
});
