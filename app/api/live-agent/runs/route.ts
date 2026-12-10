import { z } from 'zod';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { adminClient } from '@/mcp/auth';
import { liveAgentEnabled } from '@/lib/live-agent/server';
import type {RunEvent} from '@/lib/live-agent/types';
export const runtime = 'nodejs';
const columns = 'id,project_id,base_revision,phase,sequence,checkpoint_version,committed_revision,created_at,updated_at,expires_at';
export async function GET(request: Request) {
 if (!liveAgentEnabled()) return Response.json({error:'Unavailable'},{status:404});
 const query=z.object({run_id:z.string().uuid().optional(),after:z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0)}).strict().safeParse(Object.fromEntries(new URL(request.url).searchParams));
 if (!query.success) return Response.json({error:'Invalid query'},{status:400});
 const db=await createServerSupabaseClient();
 const {data:{user}}=await db.auth.getUser();
 if (!user) return Response.json({error:'Sign in required'},{status:401});
 try {
  // Receipts are durable even if a process died between commit and activity delivery.
  const {error:reconcileError}=await adminClient().rpc('agent_reconcile_runs',{p_owner:user.id});
  if(reconcileError) throw reconcileError;
  const headers={'Cache-Control':'private, no-store'};
  if (!query.data.run_id) {
   const {data,error}=await db.from('agent_runs').select(columns).order('updated_at',{ascending:false}).limit(50);
   if(error) throw error;
   return Response.json({runs:(data ?? []).map(expire)},{headers});
  }
  const {data:run,error}=await db.from('agent_runs').select(columns).eq('id',query.data.run_id).maybeSingle();
  if(error) throw error;
  if(!run) return Response.json({error:'Run unavailable'},{status:404,headers});
  const summaryColumns = process.env.LIVE_AGENT_CONTINUITY === 'true' ? ',observed_summary,decision_summary' : '';
  const {data:events,error:eventError}=await db.from('agent_run_events').select('run_id,sequence,phase,checkpoint_version,committed_revision,created_at' + summaryColumns)
    .eq('run_id',run.id).gt('sequence',query.data.after).order('sequence').limit(101);
  if(eventError) throw eventError;
  // Supabase cannot infer fields from the feature-dependent select string above.
  const confirmedEvents=(events ?? []) as unknown as RunEvent[];
  // A commit can land between the run and event reads. Never send newer events with an older run snapshot.
  let confirmedRun=run;
  if(confirmedEvents.some(event=>event.sequence>run.sequence)) {
   const {data:latest,error:latestError}=await db.from('agent_runs').select(columns).eq('id',run.id).maybeSingle();
   if(latestError || !latest) throw latestError ?? new Error('Run unavailable');
   confirmedRun=latest;
  }
  return Response.json({run:expire(confirmedRun),events:confirmedEvents.slice(0,100),has_more:confirmedEvents.length>100},{headers});
 } catch {return Response.json({error:'Activity temporarily unavailable'},{status:503});}
}
function expire<T extends {expires_at:string;phase:string}>(run:T):T {
 return !['saved','conflict','needs_attention','inactive'].includes(run.phase) && Date.parse(run.expires_at)<=Date.now()? {...run,phase:'inactive'}:run;
}
