import { z } from 'zod';

/** Optional transport metadata, deliberately outside signed build/write payloads. */
export const runMetadataSchema = z.object({
  run_ref: z.string().uuid(),
  decision_summary: z.string().trim().min(1).max(600).optional(),
  signal: z.enum(['cancelled', 'abandoned']).optional(),
}).strict();
export type RunMetadata = z.infer<typeof runMetadataSchema>;

const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
export const observedSummarySchema = z.object({
  effects: z.array(z.string().max(200)).max(8).default([]),
  affected_entity_ids: z.array(identifier).max(50).default([]),
  checks: z.array(z.object({
    code: identifier,
    status: z.enum(['passed', 'warning', 'failed']),
    summary: z.string().max(200),
  }).strict()).max(12).default([]),
  safe_arguments: z.object({
    batch_count: z.number().int().min(0).max(5).optional(),
    operation_count: z.number().int().min(0).max(500).optional(),
    floor_count: z.number().int().min(0).max(100000).optional(),
    room_count: z.number().int().min(0).max(100000).optional(),
    opening_count: z.number().int().min(0).max(100000).optional(),
    furniture_count: z.number().int().min(0).max(100000).optional(),
    light_count: z.number().int().min(0).max(100000).optional(),
    stair_count: z.number().int().min(0).max(100000).optional(),
    auto_repair: z.boolean().optional(),
    handoff: z.enum(['draft', 'reference_verified']).optional(),
  }).strict().optional(),
  elapsed_ms: z.number().int().min(0).max(86_400_000).optional(),
  error_code: z.enum(['revision_conflict', 'preview_mismatch', 'rate_limited', 'unavailable', 'invalid_input']).optional(),
}).strict();
export type ObservedSummary = z.infer<typeof observedSummarySchema>;

/** Plain public summaries only: never accept a reasoning trace or arbitrary payload. */
export function publicSummary(value: string, limit = 600): string {
  const normalized = value.normalize('NFKC');
  if (/(?:chain[ -]of[ -]thought|private reasoning|<\/?(?:analysis|thinking)>|BEGIN [A-Z ]*PRIVATE KEY|```|[\[{]\s*"[^"\n]+"\s*:)/i.test(normalized))
    return 'Summary omitted because it contained private content.';
  return normalized
    .replace(/https?:\/\/\S+/gi, '[link omitted]')
    .replace(/\b(?:Bearer\s+\S+|(?:rsmcp_|sk-|sk_)[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/gi, '[redacted]')
    .replace(/\b(?:password|secret|token|api[_ -]?key|authorization|cookie)["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|\S+)/gi, '[redacted]')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, limit);
}

export function sanitizeObservedSummary(input: unknown): ObservedSummary {
  const summary = observedSummarySchema.parse(input);
  return { ...summary, effects: summary.effects.map(text => publicSummary(text, 200)),
    checks: summary.checks.map(check => ({ ...check, summary: publicSummary(check.summary, 200) })) };
}

/** URL must come from trusted server integration, never tool arguments or rationale. */
export function trustedClaudeConversationUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 200) return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && url.hostname === 'claude.ai' && !url.port && !url.username && !url.password &&
      /^\/chat\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(url.pathname) && !url.search && !url.hash)
      return url.href;
  } catch { /* no link for malformed URLs */ }
}
