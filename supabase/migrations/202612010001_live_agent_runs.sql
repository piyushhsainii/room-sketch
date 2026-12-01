-- Phase 1: optional activity, isolated from authoritative project writes.
create table public.agent_runs (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 project_id uuid references public.projects(id) on delete cascade, base_revision text,
 token_id uuid not null, request_id uuid not null, request_key text not null, save_hash text,
 phase text not null default 'preparing' check (phase in ('preparing','building','validating','preview_ready','saving','saved','needs_attention','conflict','inactive')),
 sequence bigint not null default 0, checkpoint_version integer not null default 0,
 committed_revision text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '24 hours', unique(owner_id,request_key)
);
create index agent_runs_owner_recent on public.agent_runs(owner_id, updated_at desc);
create table public.agent_run_events (
 run_id uuid not null references public.agent_runs(id) on delete cascade, sequence bigint not null,
 phase text not null, checkpoint_version integer, committed_revision text, event_key text not null,
 created_at timestamptz not null default now(), primary key(run_id,sequence), unique(run_id,event_key)
);
alter table public.agent_runs enable row level security;
alter table public.agent_run_events enable row level security;
revoke all on public.agent_runs, public.agent_run_events from public, anon, authenticated;
grant select on public.agent_runs, public.agent_run_events to authenticated;
grant all on public.agent_runs, public.agent_run_events to service_role;
create policy agent_runs_owner on public.agent_runs for select to authenticated using(owner_id=auth.uid());
create policy agent_events_owner on public.agent_run_events for select to authenticated using(exists(select 1 from public.agent_runs r where r.id=run_id and r.owner_id=auth.uid()));
-- No client sends; an authenticated account may receive only its own private topic.
create policy agent_activity_receive on realtime.messages for select to authenticated
 using (extension='broadcast' and realtime.topic()='agent-activity:' || (select auth.uid())::text);

create function public.agent_run_event(p_run uuid, p_owner uuid, p_phase text, p_key text,
 p_checkpoint integer default null, p_revision text default null, p_project uuid default null)
returns public.agent_runs language plpgsql security definer set search_path='' as $$
declare r public.agent_runs;
begin
 select * into r from public.agent_runs where id=p_run and owner_id=p_owner for update;
 if not found then raise exception 'run_not_found'; end if;
 if exists(select 1 from public.agent_run_events where run_id=p_run and event_key=p_key) then return r; end if;
 if p_revision is not null and p_phase<>'saved' then raise exception 'invalid_revision_event'; end if;
 if p_checkpoint is not null and (p_checkpoint<1 or p_checkpoint>10000) then raise exception 'invalid_checkpoint'; end if;
 if r.phase='saved' or (r.expires_at<=now() and p_phase<>'inactive') then return r; end if;
 if p_phase='saved' and not exists(select 1 from public.mcp_operations o where o.token_id=r.token_id
   and o.request_id=r.request_id and o.payload_hash=r.save_hash and o.result->>'project_id'=p_project::text
   and o.result->>'revision'=p_revision) then raise exception 'uncommitted_revision'; end if;
 if p_project is not null and not exists(select 1 from public.projects where id=p_project and user_id=p_owner)
   then raise exception 'project_not_found'; end if;
 update public.agent_runs set phase=p_phase, sequence=sequence+1,
   checkpoint_version=greatest(checkpoint_version,coalesce(p_checkpoint,0)),
   committed_revision=coalesce(p_revision,committed_revision), project_id=coalesce(p_project,project_id), updated_at=now(), expires_at=case when p_phase='inactive' then expires_at else now()+interval '24 hours' end
   where id=p_run returning * into r;
 insert into public.agent_run_events(run_id,sequence,phase,checkpoint_version,committed_revision,event_key)
 values(r.id,r.sequence,r.phase,nullif(r.checkpoint_version,0),r.committed_revision,p_key);
 -- Notification failures never undo an event or a build. Reads/polling reconcile.
 begin
   perform realtime.send(jsonb_strip_nulls(jsonb_build_object('run_id',r.id,'sequence',r.sequence,'phase',r.phase,
     'checkpoint_version',nullif(r.checkpoint_version,0),'committed_revision',r.committed_revision)),
     'activity','agent-activity:' || r.owner_id::text,true);
 exception when others then null;
 end;
 return r;
end $$;
revoke all on function public.agent_run_event(uuid,uuid,text,text,integer,text,uuid) from public,anon,authenticated;
grant execute on function public.agent_run_event(uuid,uuid,text,text,integer,text,uuid) to service_role;

create function public.agent_reconcile_runs(p_owner uuid) returns void
language plpgsql security definer set search_path='' as $$
declare item record;
begin
 for item in select r.id,r.owner_id,o.result from public.agent_runs r join public.mcp_operations o
   on o.token_id=r.token_id and o.request_id=r.request_id and o.payload_hash=r.save_hash
   where r.owner_id=p_owner and r.phase<>'saved' and r.expires_at>now()
 loop
   perform public.agent_run_event(item.id,item.owner_id,'saved','saved:' || (item.result->>'revision'),null,
     item.result->>'revision',(item.result->>'project_id')::uuid);
 end loop;
end $$;
revoke all on function public.agent_reconcile_runs(uuid) from public,anon,authenticated;
grant execute on function public.agent_reconcile_runs(uuid) to service_role;

create function public.agent_cleanup_runs() returns void language plpgsql security definer set search_path='' as $$
declare r record;
begin
 for r in select id,owner_id from public.agent_runs where expires_at<=now() and phase not in ('saved','inactive') loop
  perform public.agent_run_event(r.id,r.owner_id,'inactive','inactive');
 end loop;
 delete from public.agent_runs where expires_at<now()-interval '7 days';
end $$;
revoke all on function public.agent_cleanup_runs() from public,anon,authenticated;
grant execute on function public.agent_cleanup_runs() to service_role;
