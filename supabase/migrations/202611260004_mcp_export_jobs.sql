create table public.mcp_export_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  revision text,
  format text not null check (format in ('json', 'png', 'pdf', 'dxf', 'glb')),
  floor_id text check (length(floor_id) <= 100),
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'failed')),
  lease uuid,
  lease_until timestamptz,
  attempts integer not null default 0,
  content text check (length(content) <= 2800000),
  error_code text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
alter table public.mcp_export_jobs enable row level security;
revoke all on public.mcp_export_jobs from public, anon, authenticated;
grant all on public.mcp_export_jobs to service_role;
create index mcp_export_jobs_owner on public.mcp_export_jobs(owner_id, created_at desc);
create index mcp_export_jobs_expiry on public.mcp_export_jobs(expires_at);

create function public.mcp_enqueue_export(
  p_owner uuid, p_project uuid, p_format text, p_floor text, p_daily_quota integer
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare source_revision text; job public.mcp_export_jobs;
begin
  perform pg_advisory_xact_lock(hashtextextended('export:' || p_owner::text, 0));
  select floorplan_editor_state->>'revision' into source_revision from public.projects
    where id = p_project and user_id = p_owner and jsonb_typeof(floorplan_editor_state) = 'object';
  if not found then raise exception 'not_found'; end if;
  if (select count(*) from public.mcp_export_jobs where owner_id = p_owner and created_at > now() - interval '24 hours') >= p_daily_quota
    or (select count(*) from public.mcp_export_jobs where owner_id = p_owner and expires_at > now() and status in ('queued','running')) >= 3
    then raise exception 'job_quota'; end if;
  insert into public.mcp_export_jobs(owner_id, project_id, revision, format, floor_id)
    values (p_owner, p_project, source_revision, p_format, p_floor) returning * into job;
  return jsonb_build_object('job_id', job.id, 'revision', job.revision, 'status', job.status, 'expires_at', job.expires_at);
end;
$$;

create function public.mcp_claim_export(p_owner uuid, p_job uuid, p_lease uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  update public.mcp_export_jobs set status = 'running', attempts = attempts + 1, lease = p_lease,
    lease_until = now() + interval '45 seconds'
  where id = p_job and owner_id = p_owner and expires_at > now() and attempts < 3
    and (status = 'queued' or (status = 'running' and lease_until <= now()))
  returning jsonb_build_object('lease', lease, 'format', format, 'floor_id', floor_id, 'revision', revision);
$$;

create function public.cleanup_roomsketch_export_jobs()
returns void language sql security invoker set search_path = '' as $$
  delete from public.mcp_export_jobs where expires_at <= now();
$$;
revoke all on function public.mcp_enqueue_export(uuid,uuid,text,text,integer),
  public.mcp_claim_export(uuid,uuid,uuid), public.cleanup_roomsketch_export_jobs() from public, anon, authenticated;
grant execute on function public.mcp_enqueue_export(uuid,uuid,text,text,integer),
  public.mcp_claim_export(uuid,uuid,uuid), public.cleanup_roomsketch_export_jobs() to service_role;
