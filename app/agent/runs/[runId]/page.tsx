import {notFound,redirect} from 'next/navigation';
import {createServerSupabaseClient} from '@/lib/supabase/server';
import {liveAgentEnabled} from '@/lib/live-agent/server';
import {AgentRunWatch} from '@/components/agent-activity/AgentActivity';
import {AgentCheckpointWatch} from '@/components/live-agent/AgentCheckpointWatch';
import {liveCheckpointsEnabled} from '@/lib/live-agent/checkpoints.server';
export default async function WatchRunPage({params}:{params:Promise<{runId:string}>}){
 if(!liveAgentEnabled())notFound();
 const {runId}=await params;
 const db=await createServerSupabaseClient();
 const {data:{user}}=await db.auth.getUser();
 if(!user)redirect('/login');
 const timeline = process.env.LIVE_AGENT_CONTINUITY === 'true';
 return liveCheckpointsEnabled() ? <AgentCheckpointWatch runId={runId} timeline={timeline}/> : <AgentRunWatch runId={runId}/>;
}
