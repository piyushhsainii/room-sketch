import { createHmac, timingSafeEqual } from 'node:crypto';

const MAX_TTL_SECONDS = 300;

export function exportSigningKey() {
  const key = process.env.MCP_EXPORT_SIGNING_KEY;
  return key && Buffer.byteLength(key) >= 32 ? key : null;
}

export function signExport(jobId: string, expires: number, key: string) {
  return createHmac('sha256', key).update(`roomsketch-export-v1\n${jobId}\n${expires}`).digest('base64url');
}

export function verifyExport(jobId: string, expires: number, signature: string, key: string, now = Math.floor(Date.now() / 1000)) {
  if (!Number.isSafeInteger(expires) || expires <= now || expires > now + MAX_TTL_SECONDS ||
      !/^[A-Za-z0-9_-]{43}$/.test(signature)) return false;
  const expected = signExport(jobId, expires, key);
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

export function exportDownload(origin: string, jobId: string, jobExpires: string, key: string) {
  const expires = Math.min(Math.floor(Date.parse(jobExpires) / 1000), Math.floor(Date.now() / 1000) + MAX_TTL_SECONDS);
  const url = new URL(`/api/mcp/exports/${jobId}`, origin);
  url.searchParams.set('expires', String(expires));
  url.searchParams.set('signature', signExport(jobId, expires, key));
  return { download_url: url.toString(), download_expires_at: new Date(expires * 1000).toISOString() };
}
