import 'server-only';
import { createHmac } from 'node:crypto';
import type { BuildingType } from '@/components/workspace/lib/design-profile';
import { adminClient, type McpPrincipal } from './auth';
import { normalizeCatalog } from './catalog-search';
import type { Requirement } from './design-requirements';

export const catalogGapsEnabled = () => (process.env.MCP_CATALOG_GAPS ?? String(process.env.NODE_ENV !== 'production')) === 'true';
const hash = (secret: string, domain: string, value: string) => createHmac('sha256', secret).update(`${domain}\n${value}`).digest('hex');

export function catalogGapRows(secret: string, source: {
  projectId: string; revision: string; archetype: BuildingType; client: string; requirements: Requirement[];
}) {
  const project_fingerprint = hash(secret, 'project', source.projectId);
  const rows = new Map<string, {
    project_fingerprint: string; revision: string; requirement_key: string; candidate_ids: string[];
    status: Exclude<Requirement['status'], 'placed'>; archetype: string; client: string;
  }>();
  for (const item of source.requirements.slice(0, 100)) {
    if (item.status === 'placed') continue;
    const candidate_ids = (item.catalog_ids ?? []).filter(id => /^[a-z0-9_-]{1,80}$/.test(id)).slice(0, 5).sort();
    // Candidate IDs come from the registry. User prose and project IDs stay private.
    const requirement_key = candidate_ids.length ? candidate_ids.join('+') : `unknown-${hash(secret, 'requirement', normalizeCatalog(item.item)).slice(0, 24)}`;
    rows.set(requirement_key, { project_fingerprint, revision: source.revision, requirement_key, candidate_ids,
      status: item.status, archetype: source.archetype, client: source.client });
  }
  return [...rows.values()];
}

export async function recordCatalogGaps(principal: McpPrincipal, source: Omit<Parameters<typeof catalogGapRows>[1], 'client'>) {
  const key = process.env.MCP_CATALOG_GAP_KEY;
  if (!catalogGapsEnabled() || !key || Buffer.byteLength(key) < 32) return;
  const rows = catalogGapRows(key, { ...source, client: principal.credentialKind ?? 'unknown' });
  if (!rows.length) return;
  try {
    const db = adminClient();
    const signal = AbortSignal.timeout(1250);
    const { data, error } = await db.from('mcp_catalog_gap_preferences')
      .select('opted_out').eq('user_id', principal.userId).abortSignal(signal).maybeSingle();
    if (error || data?.opted_out) return;
    await db.from('mcp_catalog_gaps').upsert(rows, { onConflict: 'project_fingerprint,revision,requirement_key', ignoreDuplicates: true })
      .abortSignal(signal);
  } catch { /* A telemetry failure cannot invalidate a committed revision. */ }
}
