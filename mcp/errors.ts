export class McpToolError extends Error {
  constructor(public code: string, message: string, public details?: unknown) {
    super(message);
    this.name = 'McpToolError';
  }
}

export function publicError(error: unknown) {
  if (error instanceof McpToolError) {
    const details = error.details && typeof error.details === 'object' && !Array.isArray(error.details)
      ? error.details as Record<string, unknown> : undefined;
    return { code: error.code, message: error.message, details: error.details,
      ...(typeof details?.field === 'string' && { field: details.field }),
      suggestions: Array.isArray(details?.next_steps) ? details.next_steps : [],
      retryable: details?.retryable === true || ['revision_conflict', 'rate_limited', 'unavailable'].includes(error.code) };
  }
  return { code: 'internal_error', message: 'RoomSketch could not complete this operation. Try again with the same request_id.',
    suggestions: [], retryable: true };
}
