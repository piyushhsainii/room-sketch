import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
const db=new PGlite();
const owner='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',token='00000000-0000-4000-8000-000000000003',request='00000000-0000-4000-8000-000000000004',project='00000000-0000-4000-8000-000000000005';
let run;
before(async()=>{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 grant usage on schema auth to authenticated;
 create table public.projects(id uuid primary key,user_id uuid not null);
 create table public.mcp_operations(token_id uuid,request_id uuid,payload_hash text,result jsonb);
 create schema realtime;create table realtime.messages(extension text);
 create table realtime.deliveries(payload jsonb,event text,topic text,private boolean);
 create function realtime.topic() returns text language sql stable as $$select current_setting('test.topic',true)$$;
 create function realtime.send(payload jsonb,event text,topic text,private boolean) returns void language plpgsql as $$begin
 if current_setting('test.fail_broadcast',true)='yes' then raise exception 'offline';end if;
 insert into realtime.deliveries values(payload,event,topic,private);end$$;
 grant usage on schema realtime to authenticated;grant select on realtime.messages to authenticated;
 alter table realtime.messages enable row level security;
 insert into auth.users values('${owner}'),('${other}');insert into public.projects values('${project}','${owner}');`);
 await db.exec(await readFile(new URL('../../supabase/migrations/202612010001_live_agent_runs.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL('../../supabase/migrations/202612020002_live_agent_event_summaries.sql',import.meta.url),'utf8'));
 run=(await db.query(`insert into public.agent_runs(owner_id,token_id,request_id,request_key)values($1,$2,$3,'identity')returning id`,[owner,token,request])).rows[0].id;
});
after(()=>db.close());
async function emit(phase,key=phase,revision=null,target=null){return (await db.query('select (public.agent_run_event($1,$2,$3,$4,null,$5,$6)).*',[run,owner,phase,key,revision,target])).rows[0];}
test('a run exists without a project row, emits sanitized private notifications, and deduplicates retry',async()=>{
 const first=await emit('preparing');assert.equal(first.project_id,null);assert.equal(first.sequence,1);
 assert.equal((await emit('preparing')).sequence,1);
 await emit('building');
 const payload=(await db.query("select * from realtime.deliveries order by payload->>'sequence'")).rows[0];
 assert.equal(payload.private,true);assert.equal(payload.topic,'agent-activity:'+owner);
 assert.deepEqual(Object.keys(payload.payload).sort(),['phase','run_id','sequence']);
 assert.equal((await db.query('select count(*)::int n from public.projects')).rows[0].n,1);
});
test('cross-account run feed and private subscription are denied',async()=>{
 await db.exec(`insert into realtime.messages values('broadcast');set role authenticated;set test.uid='${other}';set test.topic='agent-activity:${owner}';`);
 assert.equal((await db.query('select * from public.agent_runs')).rows.length,0);
 assert.equal((await db.query('select * from public.agent_run_events')).rows.length,0);
 assert.equal((await db.query('select * from realtime.messages')).rows.length,0);
 await db.exec(`set test.uid='${owner}';`);
 assert.equal((await db.query('select * from public.agent_runs')).rows.length,1);
 assert.equal((await db.query('select * from realtime.messages')).rows.length,1);
 await assert.rejects(db.query(`insert into public.agent_runs(owner_id,token_id,request_id,request_key)values($1,$2,$3,'attack')`,[owner,token,request]),/permission denied/);
 await assert.rejects(db.query(`select public.agent_reconcile_runs($1)`,[owner]),/permission denied/);
 await db.exec('reset role');
});
test('broadcast outage preserves ordered events and incremental catch-up',async()=>{
 await db.exec(`set test.fail_broadcast='yes'`);await emit('validating');await emit('preview_ready');
 const events=(await db.query('select sequence,phase from public.agent_run_events where run_id=$1 and sequence>2 order by sequence',[run])).rows;
 assert.deepEqual(events.map(e=>e.sequence),[3,4]);
 await db.exec(`set test.fail_broadcast='no'`);
});
test('only a committed matching receipt can complete; read reconciliation recovers a missed completion',async()=>{
 await assert.rejects(emit('saved','saved:bad','bad',project),/uncommitted_revision/);
 await db.query('update public.agent_runs set save_hash=$2 where id=$1',[run,'signed-save']);
 await db.query('insert into public.mcp_operations values($1,$2,$3,$4)',[token,request,'different-save',JSON.stringify({project_id:project,revision:'wrong'})]);
 await db.query('select public.agent_reconcile_runs($1)',[owner]);
 assert.equal((await db.query('select phase from public.agent_runs where id=$1',[run])).rows[0].phase,'preview_ready');
 await db.query('update public.mcp_operations set payload_hash=$1,result=$2',['signed-save',JSON.stringify({project_id:project,revision:'committed'})]);
 await db.query('select public.agent_reconcile_runs($1)',[owner]);
 await db.query('select public.agent_reconcile_runs($1)',[owner]);
 const saved=(await db.query('select * from public.agent_runs where id=$1',[run])).rows[0];
 assert.equal(saved.phase,'saved');assert.equal(saved.committed_revision,'committed');assert.equal(saved.project_id,project);assert.equal(saved.sequence,5);
 await emit('building','late-message');assert.equal((await db.query('select sequence from public.agent_runs where id=$1',[run])).rows[0].sequence,5);
});
test('expired runs become inactive and old runs/events are removed',async()=>{
 const id=(await db.query(`insert into public.agent_runs(owner_id,token_id,request_id,request_key,expires_at)values($1,$2,$3,'expired',now()-interval '1 hour')returning id`,[owner,token,request])).rows[0].id;
 await db.exec('select public.agent_cleanup_runs()');
 assert.equal((await db.query('select phase from public.agent_runs where id=$1',[id])).rows[0].phase,'inactive');
 await db.query(`update public.agent_runs set expires_at=now()-interval '8 days' where id=$1`,[id]);await db.exec('select public.agent_cleanup_runs()');
 assert.equal((await db.query('select * from public.agent_runs where id=$1',[id])).rows.length,0);
});

test('decision summaries are owner-only, excluded from broadcast and stable on retry',async()=>{
 const id=(await db.query("insert into public.agent_runs(owner_id,token_id,request_id,request_key) values($1,$2,$3,'summary') returning id",[owner,token,request])).rows[0].id;
 const record = (account, decision) => db.query("select public.agent_run_event_with_summary($1,$2,'preview_ready','preview_ready',null,null,null,$3,$4)",[id,account,JSON.stringify({checks:[{code:'workspace_readiness',status:'passed'}]}),decision]);
 await assert.rejects(record(other,'Wrong owner'),/run_not_found/);
 await record(owner,'Keep entrance clear');
 await record(owner,'Changed retry');
 const deliveries=(await db.query("select payload from realtime.deliveries where payload->>'run_id'=$1",[id])).rows;
 assert.equal(deliveries.length,1);
 assert.deepEqual(Object.keys(deliveries[0].payload).sort(),['phase','run_id','sequence']);
 await db.exec("set role authenticated;set test.uid='"+other+"'");
 assert.equal((await db.query('select decision_summary from public.agent_run_events where run_id=$1',[id])).rows.length,0);
 await assert.rejects(record(owner,'Forbidden client write'),/permission denied/);
 await db.exec("set test.uid='"+owner+"'");
 assert.deepEqual((await db.query('select decision_summary from public.agent_run_events where run_id=$1',[id])).rows,[{decision_summary:'Keep entrance clear'}]);
 await db.exec('reset role');
});
