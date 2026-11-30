import { redirectResponse } from '@/lib/auth/redirect-response';

test('production login redirects use the public HTTPS host behind the proxy', () => {
  const response = redirectResponse(new Request('http://localhost:3000/auth/callback', {
    headers: { host: 'roomsketch.vercel.app', 'x-forwarded-proto': 'https' },
  }), '/mcp/authorize?state=example', 303);
  expect(response.headers.get('location')).toBe('https://roomsketch.vercel.app/mcp/authorize?state=example');
});

test('local login redirects preserve the development host and port', () => {
  const response = redirectResponse(new Request('http://localhost:3000/auth/callback', {
    headers: { host: '127.0.0.1:3000' },
  }), '/mcp');
  expect(response.headers.get('location')).toBe('http://127.0.0.1:3000/mcp');
});
