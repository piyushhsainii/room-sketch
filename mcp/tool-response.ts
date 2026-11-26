import { z } from 'zod';
import { McpToolError, publicError } from './errors';
import { mcpRequestId, noteMcpOutcome, noteMcpResult } from './observability';

export const toolOutputSchema = {
  result: z.record(z.string(), z.unknown()), ok: z.boolean().optional(), warnings: z.unknown().optional(),
  request_id: z.string().optional(), data: z.record(z.string(), z.unknown()).nullable().optional(), next: z.unknown().optional(),
};

const MAX_RESULT_BYTES = 384 * 1024;
const envelopeEnabled = () => (process.env.MCP_TOOL_ENVELOPE ?? String(process.env.NODE_ENV !== 'production')) === 'true';

export function toolResult(input: unknown) {
  noteMcpResult(input);
  const value = input && typeof input === 'object' ? input as Record<string, unknown> : { value: input };
  if (Buffer.byteLength(JSON.stringify(value)) > MAX_RESULT_BYTES) {
    throw new McpToolError('response_limit', 'Result exceeds the response limit. Use get_scene with pagination or filter to one floor.',
      { next_steps: ['Read get_scene with a smaller limit or select a floor.'] });
  }
  const request_id = mcpRequestId();
  const fields = { ok: !value.error, warnings: value.warnings ?? [], request_id,
    ...(value.next !== undefined || value.next_cursor !== undefined || value.next_offset !== undefined
      ? { next: value.next ?? value.next_cursor ?? value.next_offset } : {}) };
  const envelope = { ...fields, data: fields.ok ? value : null };
  return { content: [{ type: 'text' as const, text: JSON.stringify(envelopeEnabled() ? { ...envelope, ...value } : value) }],
    structuredContent: { result: value, ...(envelopeEnabled() && envelope) } };
}

export function toolFailure(error: unknown) {
  const value = publicError(error);
  noteMcpOutcome(value.code);
  return { ...toolResult({ error: value }), isError: true };
}
