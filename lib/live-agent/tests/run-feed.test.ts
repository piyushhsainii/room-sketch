jest.mock('@/lib/supabase/server',()=>({createServerSupabaseClient:jest.fn()}));
jest.mock('@/mcp/auth',()=>({adminClient:jest.fn()}));
import {GET} from '@/app/api/live-agent/runs/route';
import {createServerSupabaseClient} from '@/lib/supabase/server';
import {adminClient} from '@/mcp/auth';
import {RunFeed,readRunPage,runFreshness,type RunFeedState} from '../run-feed';
import type {AgentRun,RunEvent} from '../types';
import {CheckpointFollower} from '../checkpoint-client';
const id='00000000-0000-4000-8000-000000000001';
const run:AgentRun={id,project_id:null,base_revision:null,phase:'building',sequence:0,checkpoint_version:0,committed_revision:null,
 created_at:new Date().toISOString(),updated_at:new Date().toISOString(),expires_at:new Date(Date.now()+86400000).toISOString()};
const event=(sequence:number):RunEvent=>({run_id:id,sequence,phase:'building'});
afterEach(()=>{delete process.env.LIVE_AGENT_SYNC;jest.restoreAllMocks();});

test('authenticated route to feed contract catches up pages and exposes only reconciled committed revisions',async()=>{
 process.env.LIVE_AGENT_SYNC='true';
 let persisted={...run,sequence:102};
 let entries=Array.from({length:102},(_,i)=>event(i+1));
 const rpc=jest.fn(async()=>{
  persisted={...persisted,phase:'saved',project_id:'project',committed_revision:'committed-receipt',sequence:103};
  if(entries.length===102)entries.push({...event(103),phase:'saved',committed_revision:'committed-receipt'});
  return {error:null};
 });
 const from=jest.fn((table:string)=>{
  let after=0;
  const query={select:()=>query,eq:()=>query,gt:(_key:string,value:number)=>{after=value;return query;},order:()=>query,
   limit:async(n:number)=>({data:entries.filter(entry=>entry.sequence>after).slice(0,n),error:null}),
   maybeSingle:async()=>({data:persisted,error:null})};
  expect(['agent_runs','agent_run_events']).toContain(table);return query;
 });
 jest.mocked(createServerSupabaseClient).mockResolvedValue({auth:{getUser:async()=>({data:{user:{id:'owner'}}})},from} as never);
 jest.mocked(adminClient).mockReturnValue({rpc} as never);
 const calls:string[]=[];
 jest.spyOn(globalThis,'fetch').mockImplementation(async(input)=>{calls.push(String(input));return GET(new Request('https://test.local'+input));});
 let state:RunFeedState|undefined;
 const feed=new RunFeed(id,next=>{state=next;});await feed.refresh();
 expect(calls).toHaveLength(2);expect(calls[1]).toContain('after=100');
 expect(rpc).toHaveBeenCalledWith('agent_reconcile_runs',{p_owner:'owner'});
 expect(state?.run).toMatchObject({phase:'saved',committed_revision:'committed-receipt'});
 expect(state?.events).toHaveLength(103);expect(state?.events.at(-1)?.committed_revision).toBe('committed-receipt');
 feed.stop();
});

test('overlapping reconnect hints coalesce, stale responses cannot roll back a committed run, events deduplicate and sort',async()=>{
 let state:RunFeedState|undefined;
 let complete!:(page:{run:AgentRun;events:RunEvent[];has_more:boolean})=>void;
 const read=jest.fn().mockImplementationOnce(()=>new Promise(resolve=>{complete=resolve;}))
  .mockResolvedValue({run:{...run,sequence:1},events:[event(1),event(2),{...event(4),run_id:'foreign'}],has_more:false});
 const feed=new RunFeed(id,next=>{state=next;},read);
 const work=feed.refresh();void feed.refresh();void feed.refresh();
 complete({run:{...run,phase:'saved',sequence:3,committed_revision:'saved'},events:[event(3),event(1),event(2),event(2)],has_more:false});
 await work;for(let i=0;i<5;i++)await Promise.resolve();
 expect(read).toHaveBeenCalledTimes(2);expect(read.mock.calls[1][1]).toBe(3);
 expect(state?.events.map(entry=>entry.sequence)).toEqual([1,2,3]);expect(state?.run?.committed_revision).toBe('saved');
 feed.stop();
});

test('errors preserve last confirmed data, retry recovers and a new run starts at zero',async()=>{
 let state:RunFeedState|undefined;
 const read=jest.fn().mockResolvedValueOnce({run,events:[event(1)],has_more:false})
  .mockRejectedValueOnce(new Error('offline')).mockResolvedValue({run:{...run,sequence:2},events:[event(2)],has_more:false});
 const feed=new RunFeed(id,next=>{state=next;},read);await feed.refresh();await feed.refresh();
 expect(state).toMatchObject({loaded:true,error:'offline'});expect(state?.events).toHaveLength(1);
 await feed.refresh();expect(state?.error).toBe('');expect(state?.events).toHaveLength(2);feed.stop();
 const other=new RunFeed('other',()=>{},read);await other.refresh();expect(read.mock.calls.at(-1)?.[1]).toBe(0);other.stop();
});

test('stalled pagination fails visibly; stopped sessions never publish late responses',async()=>{
 const publish=jest.fn();const feed=new RunFeed(id,publish,async()=>({run,events:[],has_more:true}));
 await feed.refresh();expect(publish.mock.calls.at(-1)?.[0].error).toMatch(/stalled/);feed.stop();
 let finish!:(value:{run:AgentRun;events:RunEvent[];has_more:boolean})=>void;
 const late=new RunFeed(id,publish,()=>new Promise(resolve=>{finish=resolve;}));
 publish.mockClear();const work=late.refresh();late.stop();finish({run,events:[event(1)],has_more:false});await work;expect(publish).not.toHaveBeenCalled();
});

test.each([401,404,503])('HTTP %s is visible to the watch view',async status=>{
 jest.spyOn(globalThis,'fetch').mockResolvedValue(new Response('{}',{status}));
 await expect(readRunPage(id,0,new AbortController().signal)).rejects.toMatchObject({status});
});

test('failed receipt reconciliation returns retryable failure rather than claiming synchronized status',async()=>{
 process.env.LIVE_AGENT_SYNC='true';
 jest.mocked(createServerSupabaseClient).mockResolvedValue({auth:{getUser:async()=>({data:{user:{id:'owner'}}})}} as never);
 jest.mocked(adminClient).mockReturnValue({rpc:async()=>({error:{code:'unavailable'}})} as never);
 expect((await GET(new Request('https://test.local/api/live-agent/runs'))).status).toBe(503);
});

test('a save committed between run and event reads returns a reconciled snapshot',async()=>{
 process.env.LIVE_AGENT_SYNC='true';let reads=0;
 const saved={...run,phase:'saved',sequence:2,project_id:'project',committed_revision:'receipt'};
 const query={select:()=>query,eq:()=>query,gt:()=>query,order:()=>query,
  maybeSingle:async()=>({data:++reads===1?{...run,sequence:1}:saved,error:null}),
  limit:async()=>({data:[{...event(2),phase:'saved',committed_revision:'receipt'}],error:null})};
 jest.mocked(createServerSupabaseClient).mockResolvedValue({auth:{getUser:async()=>({data:{user:{id:'owner'}}})},from:()=>query} as never);
 jest.mocked(adminClient).mockReturnValue({rpc:async()=>({error:null})} as never);
 const response=await GET(new Request('https://test.local/api/live-agent/runs?run_id='+id));
 expect((await response.json()).run).toMatchObject(saved);expect(reads).toBe(2);
});

test('checkpoint reconnect clears the error even when no new geometry is available',async()=>{
 const healthy=jest.fn(),error=jest.fn();
 const read=jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({version:0,checkpoint:null});
 const follower=new CheckpointFollower({read,apply:jest.fn(),error,healthy});
 follower.refresh();for(let i=0;i<5;i++)await Promise.resolve();expect(error).toHaveBeenCalledTimes(1);
 follower.refresh();for(let i=0;i<5;i++)await Promise.resolve();expect(healthy).toHaveBeenCalledTimes(1);follower.stop();
});

test('transport connectivity does not imply an active run',()=>{
 const now=Date.now();
 expect(runFreshness(run,now)).toBe('active');expect(runFreshness(run,now+180000)).toBe('stale');
 expect(runFreshness({...run,expires_at:new Date(now-1).toISOString()},now)).toBe('inactive');
 expect(runFreshness({...run,phase:'saved'},now+999999999)).toBe('completed');
 expect(runFreshness({...run,phase:'needs_attention'},now)).toBe('attention');
});
