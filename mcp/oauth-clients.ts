import 'server-only';
import { adminClient } from './auth';
import { clientMetadataUrl, clientSchema, durableClientId, registeredClient } from './oauth';
import { fetchClientMetadata, parseClientMetadata } from './oauth-client-metadata';
import { connectorOAuthEnabled } from './oauth-metadata';

export async function resolveOAuthClient(id: string) {
  const legacy = registeredClient(id);
  if (legacy || !connectorOAuthEnabled()) return legacy;

  if (durableClientId.test(id)) {
    const { data, error } = await adminClient().from('mcp_oauth_clients')
      .select('client_name,redirect_uris').eq('id', id).maybeSingle();
    if (error) throw error;
    const parsed = clientSchema.safeParse(data);
    return parsed.success ? parsed.data : null;
  }

  if (!clientMetadataUrl(id)) return null;
  const db = adminClient();
  const { data, error } = await db.from('mcp_oauth_metadata_cache').select('document').eq('id', id)
    .gt('expires_at', new Date().toISOString()).maybeSingle();
  if (error) throw error;
  if (data) return parseClientMetadata(id, data.document);

  const metadata = await fetchClientMetadata(id);
  if (!metadata) return null;
  const { error: cacheError } = await db.from('mcp_oauth_metadata_cache').upsert({
    id, document: { ...metadata, client_id: id }, expires_at: new Date(Date.now() + 300_000).toISOString(),
  });
  if (cacheError) throw cacheError;
  return metadata;
}
