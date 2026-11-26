import { createHmac, timingSafeEqual } from 'node:crypto';
import { payloadHash } from './payload-hash';
import { McpToolError } from './errors';

function key() {
  const secret = process.env.MCP_PREVIEW_SIGNING_KEY ?? process.env.MCP_OAUTH_SIGNING_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new McpToolError('unavailable', 'Preview signing requires a stable server signing key.');
  return secret;
}

export function signPreview(binding: unknown, now = Date.now()) {
  const data = Buffer.from(JSON.stringify({ hash: payloadHash(binding), expires: now + 15 * 60_000 })).toString('base64url');
  return `${data}.${createHmac('sha256', key()).update(data).digest('base64url')}`;
}

export function verifyPreview(token: string, binding: unknown, now = Date.now()) {
  const secret = key();
  try {
    const [data, signature, extra] = token.split('.');
    const expected = createHmac('sha256', secret).update(data).digest();
    const supplied = Buffer.from(signature, 'base64url');
    if (extra || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) throw new Error();
    const receipt = JSON.parse(Buffer.from(data, 'base64url').toString());
    if (!Number.isSafeInteger(receipt.expires) || receipt.expires <= now || receipt.hash !== payloadHash(binding)) throw new Error();
  } catch {
    throw new McpToolError('preview_mismatch', 'Preview expired or the proposal changed. Preview the current proposal again.');
  }
}
