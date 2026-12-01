-- Apply after Phase 1's 202612010001_live_agent_runs.sql. Drafts are never project revisions.
alter table public.agent_runs add column checkpoint_batch bigint not null default -1;
create table public.agent_run_checkpoints (
  run_id uuid not null references public.agent_runs(id) on delete cascade,
  version integer not null check(version > 0), sequence bigint not null,
  document jsonb not null check(octet_length(document::text) <= 4194304),
  affected_entity_ids text[] not null default '{}' check(cardinality(affected_entity_ids) <= 500),
  created_at timestamptz not null default now(), expires_at timestamptz not null,
  primary key(run_id,version)
);
create index agent_checkpoint_expiry on public.agent_run_checkpoints(expires_at);
alter table public.agent_run_checkpoints enable row level security;
revoke all on public.agent_run_checkpoints from public,anon,authenticated;
grant select on public.agent_run_checkpoints to authenticated;
grant all on public.agent_run_checkpoints to service_role;
create policy agent_checkpoints_owner on public.agent_run_checkpoints for select to authenticated
 using(expires_at > now() and exists(select 1 from public.agent_runs r
   where r.id=run_id and r.owner_id=auth.uid() and r.expires_at>now()));

create function public.agent_write_checkpoint(p_run uuid,p_owner uuid,p_batch integer,p_final boolean,
 p_document jsonb,p_affected text[] default '{}') returns integer
 language plpgsql security definer set search_path='' as $$
declare r public.agent_runs; v integer; ordinal bigint;
begin
 if p_batch<0 or p_batch is null or p_final is null then raise exception 'invalid_batch'; end if;
 ordinal := p_batch::bigint*2+case when p_final then 1 else 0 end;
 select * into r from public.agent_runs where id=p_run and owner_id=p_owner for update;
 if not found then raise exception 'run_not_found'; end if;
 if r.expires_at<=now() or r.phase in ('saved','inactive','conflict') or ordinal<=r.checkpoint_batch then return null; end if;
 if p_document is null or jsonb_typeof(p_document)<>'object' or octet_length(p_document::text)>4194304
   or jsonb_typeof(p_document->'projectFloorPlan'->'floors') is distinct from 'array'
   or jsonb_array_length(p_document->'projectFloorPlan'->'floors') not between 1 and 20
   or cardinality(p_affected)>500 then raise exception 'invalid_checkpoint'; end if;
 v := r.checkpoint_version+1;
 insert into public.agent_run_checkpoints(run_id,version,sequence,document,affected_entity_ids,expires_at)
 values(p_run,v,r.sequence+1,p_document,coalesce(p_affected,'{}'),r.expires_at);
 update public.agent_runs set checkpoint_batch=ordinal where id=p_run;
 -- The version and sanitized notification commit with the snapshot. Geometry never enters Broadcast.
 perform public.agent_run_event(p_run,p_owner,case when p_final then 'preview_ready' else 'building' end,
   'checkpoint:' || v::text,v,null,null);
 delete from public.agent_run_checkpoints where run_id=p_run and version<=v-3;
 return v;
end $$;
revoke all on function public.agent_write_checkpoint(uuid,uuid,integer,boolean,jsonb,text[]) from public,anon,authenticated;
grant execute on function public.agent_write_checkpoint(uuid,uuid,integer,boolean,jsonb,text[]) to service_role;

create function public.agent_cleanup_checkpoints() returns integer
 language plpgsql security definer set search_path='' as $$
declare removed integer;
begin
 delete from public.agent_run_checkpoints c where c.expires_at<=now()
   or not exists(select 1 from public.agent_runs r where r.id=c.run_id and r.expires_at>now());
 get diagnostics removed = row_count;
 return removed;
end $$;
revoke all on function public.agent_cleanup_checkpoints() from public,anon,authenticated;
grant execute on function public.agent_cleanup_checkpoints() to service_role;
