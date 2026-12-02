import { observedSummarySchema, publicSummary, trustedClaudeConversationUrl, type ObservedSummary } from './continuity-validation';

export type TimelineEntry = {
  runId: string; sequence: number; stage: string; confirmedAt: string;
  observed: ObservedSummary; agentSummary?: string; committedRevision?: string;
};
export type TimelineTab = 'activity' | 'decisions' | 'checks';

/** Feed adapter: use authenticated persisted events, never Broadcast payloads. */
export function presentTimeline(entries: readonly TimelineEntry[], runId: string, tab: TimelineTab) {
  const bySequence = new Map<number, TimelineEntry>();
  for (const entry of entries) {
    const parsed = observedSummarySchema.safeParse(entry.observed);
    if (entry.runId !== runId || !Number.isSafeInteger(entry.sequence) || entry.sequence < 1 ||
      !Number.isFinite(Date.parse(entry.confirmedAt)) || !parsed.success || typeof entry.stage !== 'string') continue;
    // First persisted receipt wins; reconnect replays do not add duplicate rows.
    if (!bySequence.has(entry.sequence)) bySequence.set(entry.sequence, { runId: entry.runId,
      sequence: entry.sequence, stage: entry.stage, confirmedAt: entry.confirmedAt, observed: parsed.data,
      ...(typeof entry.agentSummary === 'string' && { agentSummary: entry.agentSummary }),
      ...(typeof entry.committedRevision === 'string' && /^[0-9a-f-]{36}$/i.test(entry.committedRevision) && { committedRevision: entry.committedRevision }),
    });
  }
  const ordered = [...bySequence.values()].sort((a, b) => a.sequence - b.sequence);
  return {
    lastConfirmedAt: ordered.at(-1)?.confirmedAt,
    rows: ordered.filter(entry => tab === 'activity' || (tab === 'decisions' ? entry.agentSummary : entry.observed.checks.length))
      .slice(-100).map(entry => ({ ...entry,
        stage: publicSummary(entry.stage, 60),
        agentSummary: entry.agentSummary ? publicSummary(entry.agentSummary) : undefined,
        observed: { ...entry.observed,
          effects: entry.observed.effects.map(text => publicSummary(text, 200)),
          checks: entry.observed.checks.map(check => ({ ...check, summary: publicSummary(check.summary, 200) })) },
      })),
  };
}

export const continueConversationLink = trustedClaudeConversationUrl;
