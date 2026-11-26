import 'server-only';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { z } from 'zod';
import { clientMetadataUrl, clientSchema } from './oauth';

const maxDocumentBytes = 12 * 1024;
const timeoutMs = 2500;
const specialIPv4 = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) specialIPv4.addSubnet(address, prefix, 'ipv4');

const globalIPv6 = new BlockList();
globalIPv6.addSubnet('2000::', 3, 'ipv6');
const specialIPv6 = new BlockList();
for (const [address, prefix] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
] as const) specialIPv6.addSubnet(address, prefix, 'ipv6');

export function publicMetadataAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !specialIPv4.check(address, 'ipv4');
  return family === 6 && globalIPv6.check(address, 'ipv6') && !specialIPv6.check(address, 'ipv6');
}

const metadataSchema = clientSchema.extend({
  client_id: z.string(),
  client_name: z.string().trim().min(1).max(80),
  token_endpoint_auth_method: z.string().max(80).optional(),
  token_endpoint_auth_methods_supported: z.array(z.string().max(80)).min(1).max(10).optional(),
}).refine(document => document.token_endpoint_auth_methods_supported
  ? document.token_endpoint_auth_methods_supported.includes('none')
  : (document.token_endpoint_auth_method ?? 'none') === 'none');

export function parseClientMetadata(id: string, data: unknown) {
  const parsed = metadataSchema.safeParse(data);
  if (!parsed.success || parsed.data.client_id !== id) return null;
  const { client_name, redirect_uris } = parsed.data;
  return { client_name, redirect_uris };
}

type FetchOptions = { signal: AbortSignal };

function readPinnedDocument(url: URL, address: string, { signal }: FetchOptions): Promise<unknown> {
  return new Promise(resolve => {
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    const incoming = request({
      hostname: address, port: 443, servername: isIP(hostname) ? undefined : hostname,
      path: url.pathname + url.search, signal, agent: false,
      headers: { Host: url.host, Accept: 'application/json', 'Accept-Encoding': 'identity' },
    }, response => {
      const mime = response.headers['content-type']?.split(';')[0].trim().toLowerCase();
      if (response.statusCode !== 200 || mime !== 'application/json' ||
          Number(response.headers['content-length'] ?? 0) > maxDocumentBytes) {
        response.destroy();
        resolve(null);
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxDocumentBytes) {
          response.destroy();
          resolve(null);
        } else chunks.push(chunk);
      });
      response.on('error', () => resolve(null));
      response.on('aborted', () => resolve(null));
      response.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch { resolve(null); }
      });
    });
    incoming.on('error', () => resolve(null));
    incoming.end();
  });
}

export async function fetchClientMetadata(id: string) {
  const url = clientMetadataUrl(id);
  if (!url) return null;
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const result = await Promise.race([
      new Promise<null>(resolve => controller.signal.addEventListener('abort', () => resolve(null), { once: true })),
      (async () => {
        const addresses = isIP(hostname) ? [{ address: hostname }] : await lookup(hostname, { all: true });
        if (!addresses.length || addresses.some(({ address }) => !publicMetadataAddress(address)) || controller.signal.aborted) return null;
        return readPinnedDocument(url, addresses[0].address, { signal: controller.signal });
      })(),
    ]);
    return parseClientMetadata(id, result);
  } catch { return null; }
  finally { clearTimeout(timeout); }
}
