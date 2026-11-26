jest.mock('node:dns/promises', () => ({ lookup: jest.fn() }));
jest.mock('node:https', () => ({ request: jest.fn() }));

import { EventEmitter } from 'node:events';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { fetchClientMetadata, publicMetadataAddress } from '../oauth-client-metadata';
import { matchesClientRedirect } from '../oauth';

const id = 'https://connector.example/metadata.json';
const document = { client_id: id, client_name: 'Claude', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] };
const lookupMock = jest.mocked(lookup) as unknown as jest.Mock;
const requestMock = jest.mocked(request) as unknown as jest.Mock;

beforeEach(() => {
  process.env.MCP_CONNECTOR_OAUTH = 'true';
  lookupMock.mockReset().mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
  requestMock.mockReset();
});

function respond(statusCode: number, chunks: string[], headers: Record<string, string> = {}) {
  requestMock.mockImplementation((_options, onResponse) => {
    const response = Object.assign(new EventEmitter(), {
      statusCode, headers: { 'content-type': 'application/json', ...headers }, destroy: jest.fn(),
    });
    return Object.assign(new EventEmitter(), {
      end() {
        onResponse(response);
        for (const chunk of chunks) response.emit('data', Buffer.from(chunk));
        response.emit('end');
      },
    });
  });
}

test.each(['127.1.0.1', '10.0.0.1', '192.168.7.1', '169.254.1.1', '100.64.0.1', '::1', '::ffff:127.0.0.1', 'fe80::1', 'fd00::1'])
('blocks non-public DNS addresses (%s)', async address => {
  lookupMock.mockResolvedValue([{ address: '93.184.216.34' }, { address }]);
  expect(publicMetadataAddress(address)).toBe(false);
  expect(await fetchClientMetadata(id)).toBeNull();
  expect(requestMock).not.toHaveBeenCalled();
});

test('accepts valid metadata while pinning the connection to the validated address', async () => {
  respond(200, [JSON.stringify(document)]);
  expect(await fetchClientMetadata(id)).toEqual({ client_name: 'Claude', redirect_uris: document.redirect_uris });
  expect(requestMock).toHaveBeenCalledWith(expect.objectContaining({
    hostname: '93.184.216.34', servername: 'connector.example', path: '/metadata.json', agent: false,
  }), expect.any(Function));
});

test('does not follow metadata redirects or parse oversized documents', async () => {
  respond(302, [], { location: 'https://127.0.0.1/metadata.json' });
  expect(await fetchClientMetadata(id)).toBeNull();
  expect(requestMock).toHaveBeenCalledTimes(1);
  respond(200, [JSON.stringify(document), ' '.repeat(13 * 1024)]);
  expect(await fetchClientMetadata(id)).toBeNull();
});

test('requires the exact client identifier and allowed redirect URLs', async () => {
  respond(200, [JSON.stringify({ ...document, client_id: 'https://other.example/metadata.json' })]);
  expect(await fetchClientMetadata(id)).toBeNull();
  respond(200, [JSON.stringify({ ...document, redirect_uris: ['https://other.example/oauth'] })]);
  expect(await fetchClientMetadata(id)).toBeNull();
});

test('supports Codex portless metadata callbacks without widening the path', async () => {
  const redirect_uris = ['http://127.0.0.1/callback'];
  respond(200, [JSON.stringify({ ...document, redirect_uris })]);
  expect((await fetchClientMetadata(id))?.redirect_uris).toEqual(redirect_uris);
  expect(matchesClientRedirect(redirect_uris, 'http://127.0.0.1:8180/callback')).toBe(true);
  expect(matchesClientRedirect(redirect_uris, 'http://127.0.0.1:8180/something-else')).toBe(false);
  expect(matchesClientRedirect(redirect_uris, 'http://localhost:8180/callback')).toBe(false);
  expect(matchesClientRedirect(['http://127.0.0.1:8181/callback'], 'http://127.0.0.1:8180/callback')).toBe(false);
});

test('accepts the public client method when advertised alongside a private preference', async () => {
  respond(200, [JSON.stringify({ ...document, token_endpoint_auth_method: 'private_key_jwt',
    token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'] })]);
  expect(await fetchClientMetadata(id)).not.toBeNull();
  respond(200, [JSON.stringify({ ...document, token_endpoint_auth_method: 'private_key_jwt' })]);
  expect(await fetchClientMetadata(id)).toBeNull();
});
