'use client';

import { useId, useState } from 'react';
import { continueConversationLink, presentTimeline, type TimelineEntry, type TimelineTab } from '@/lib/live-agent/timeline-presentation';

export type RunTimelinePanelProps = {
  runId: string;
  entries: TimelineEntry[];
  connection: 'live' | 'reconnecting' | 'paused' | 'offline';
  /** Populated only by a trusted server integration; never from an agent argument. */
  trustedConversationUrl?: string;
};

/** Slot into LiveAgentWatchViewer.activityRail. No subscriptions, canvas mounts, or autosaves. */
export function RunTimelinePanel({ runId, entries, connection, trustedConversationUrl }: RunTimelinePanelProps) {
  const [tab, setTab] = useState<TimelineTab>('activity');
  const id = useId();
  const { rows, lastConfirmedAt } = presentTimeline(entries, runId, tab);
  const conversationUrl = continueConversationLink(trustedConversationUrl);
  return <section aria-label="Build timeline" className="space-y-4 p-4 text-sm">
    <div className="flex flex-wrap gap-2" role="group" aria-label="Timeline views">
      {(['activity', 'decisions', 'checks'] as const).map(value => <button key={value} type="button"
        aria-pressed={value === tab} aria-controls={id} onClick={() => setTab(value)}
        className={`rounded-md px-3 py-2 capitalize ${tab === value ? 'bg-neutral-800 text-white' : 'bg-neutral-100 text-neutral-700'}`}>{value}</button>)}
    </div>
    <p role="status" className="text-neutral-500">
      {connection === 'live' ? 'Live activity' : connection === 'paused' ? 'Following paused' : connection === 'offline' ? 'Offline' : 'Reconnecting'}
      {lastConfirmedAt && <> · Last confirmed <time dateTime={lastConfirmedAt}>{new Date(lastConfirmedAt).toISOString().replace('T', ' ').slice(0, 19)} UTC</time></>}
    </p>
    <div id={id}>
      {!rows.length && <p className="text-neutral-500">{tab === 'decisions' ? 'No agent summaries yet.' : tab === 'checks' ? 'No confirmed checks yet.' : 'Waiting for confirmed activity.'}</p>}
      <ol className="space-y-4">{rows.map(entry => <li key={entry.sequence} className="rounded-lg border border-neutral-200 p-3">
        <p className="font-medium capitalize">{entry.stage}</p>
        <time className="text-xs text-neutral-500" dateTime={entry.confirmedAt}>{new Date(entry.confirmedAt).toISOString().slice(11, 19)} UTC</time>
        {tab === 'activity' && <>
          {entry.observed.effects.length > 0 && <div><p className="mt-2 font-medium">Verified effects</p><ul>{entry.observed.effects.map((effect, i) => <li key={i}>{effect}</li>)}</ul></div>}
          {entry.committedRevision !== undefined && <p>Saved revision {entry.committedRevision}</p>}
          {entry.observed.affected_entity_ids.length > 0 && <p className="mt-2 break-words">Affected entities: {entry.observed.affected_entity_ids.join(', ')}</p>}
          {entry.observed.safe_arguments && <dl className="mt-2">{Object.entries(entry.observed.safe_arguments).map(([key, value]) => <div key={key}><dt className="inline">{key.replaceAll('_', ' ')}: </dt><dd className="inline">{String(value)}</dd></div>)}</dl>}
          {entry.observed.elapsed_ms !== undefined && <p>Elapsed: {(entry.observed.elapsed_ms / 1000).toFixed(1)} s</p>}
          {entry.observed.error_code && <p>Needs attention: {entry.observed.error_code.replaceAll('_', ' ')}. Review the latest activity before retrying.</p>}
        </>}
        {tab === 'decisions' && <div className="mt-2"><p className="font-medium">Agent-supplied rationale</p><p>{entry.agentSummary}</p></div>}
        {tab === 'checks' && <ul className="mt-2">{entry.observed.checks.map((check, i) => <li key={i}><span className="font-medium capitalize">{check.status}</span>: {check.summary}</li>)}</ul>}
      </li>)}</ol>
    </div>
    {conversationUrl && <a href={conversationUrl} target="_blank" rel="noopener noreferrer" className="inline-block underline">Continue in Claude</a>}
  </section>;
}
