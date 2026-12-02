'use client';

import { AgentRunWatch } from '@/components/agent-activity/AgentActivity';
import { useAgentActivity } from '@/lib/live-agent/client';
import { LiveAgentWatchViewer } from './LiveAgentWatchViewer';

export function AgentCheckpointWatch({ runId, timeline }: { runId: string; timeline?: boolean }) {
  const { runs } = useAgentActivity();
  const run = runs.find(item => item.id === runId);
  return <LiveAgentWatchViewer runId={runId} projectId={run?.project_id}
    checkpointVersion={run?.checkpoint_version} activityRail={<AgentRunWatch runId={runId} timeline={timeline} />} />;
}
