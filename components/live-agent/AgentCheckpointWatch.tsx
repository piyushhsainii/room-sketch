'use client';

import { RunWatchActivityContent } from './RunWatchActivity';
import { useRunFeed } from '@/lib/live-agent/useRunEvents';
import { useAgentActivity } from '@/lib/live-agent/client';
import { LiveAgentWatchViewer } from './LiveAgentWatchViewer';

export function AgentCheckpointWatch({ runId, timeline }: { runId: string; timeline?: boolean }) {
  const { runs, connected } = useAgentActivity();
  const hint = runs.find(item => item.id === runId);
  const activity = useRunFeed(runId,hint?.sequence ?? 0,connected);
  const run = activity.run;
  return <LiveAgentWatchViewer runId={runId} projectId={run?.project_id}
    runPhase={run?.phase} checkpointVersion={run?.checkpoint_version} activityRail={<RunWatchActivityContent {...activity} runId={runId} timeline={timeline} connected={connected}/>} />;
}
