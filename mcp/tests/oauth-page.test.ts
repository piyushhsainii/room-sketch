jest.mock('next/headers', () => ({ headers: () => new Headers({ host: new URL(OAUTH_ISSUER).host }) }));
jest.mock('@/app/fonts/inter', () => ({ inter: { variable: '' } }));
jest.mock('@/app/mcp/brand-header', () => ({ BrandHeader: () => null }));
jest.mock('@/app/docs/mcp/docs.css', () => ({}));
jest.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: () => ({ auth: { getUser } }) }));
jest.mock('../oauth-clients', () => ({ resolveOAuthClient: jest.fn() }));

import { renderToStaticMarkup } from 'react-dom/server';
import AuthorizePage from '@/app/mcp/authorize/page';
import { OAUTH_ISSUER } from '../oauth-metadata';
import { resolveOAuthClient } from '../oauth-clients';

const getUser = jest.fn();
const callback = 'http://127.0.0.1:49538/callback';
const params = {
  client_id: 'https://chatgpt.com/oauth/codex/client.json', redirect_uri: callback,
  response_type: 'code', code_challenge: 'a'.repeat(43), code_challenge_method: 'S256', state: 'test-state',
};
const page = () => AuthorizePage({ searchParams: Promise.resolve(params) }).then(renderToStaticMarkup);

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  process.env.MCP_ENABLED = 'true';
  process.env.MCP_CONNECTOR_OAUTH = 'true';
  jest.mocked(resolveOAuthClient).mockResolvedValue({ client_name: 'Codex', redirect_uris: [callback] });
});
afterEach(() => { jest.useRealTimers(); });

test.each(['client', 'session'])('stalled %s returns a retry without consent', async stage => {
  const pending = new Promise<never>(() => {});
  if (stage === 'client') jest.mocked(resolveOAuthClient).mockReturnValue(pending);
  else getUser.mockReturnValue(pending);
  const html = page();
  await jest.advanceTimersByTimeAsync(8001);
  expect(await html).toContain('Try again');
  expect(await html).not.toContain('<form');
});

test('signed-in users see consent', async () => {
  getUser.mockResolvedValue({ data: { user: { email: 'test@example.com' } } });
  expect(await page()).toContain('Allow access to RoomSketch?');
});

test('signed-out users retain OAuth state through login', async () => {
  getUser.mockResolvedValue({ data: { user: null }, error: { name: 'AuthSessionMissingError' } });
  await expect(page()).rejects.toMatchObject({ digest: expect.stringMatching(/login.*test-state/) });
});

test('session outage does not redirect to login', async () => {
  getUser.mockResolvedValue({ data: { user: null }, error: { status: 503 } });
  expect(await page()).toContain('Try again');
});
