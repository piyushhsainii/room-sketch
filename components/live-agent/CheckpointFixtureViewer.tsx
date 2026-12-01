'use client';
import { useMemo } from 'react';
import { fixtureCheckpointReader, FIXTURE_RUN_ID } from '@/lib/live-agent/checkpoint-fixtures';
import { LiveAgentWatchViewer } from './LiveAgentWatchViewer';

export function CheckpointFixtureViewer({ fortress }: { fortress: boolean }) {
  const readCheckpoint = useMemo(() => fixtureCheckpointReader(fortress), [fortress]);
  return <LiveAgentWatchViewer runId={FIXTURE_RUN_ID} readCheckpoint={readCheckpoint} />;
}
