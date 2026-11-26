create table public.mcp_mutation_audit (
  request_id uuid primary key,
  actor_id uuid references auth.users(id) on delete set null,
  client text not null check (client in ('bearer','oauth','codex','claude','chatgpt','inspector','unknown')),
  tool text not null check (tool ~ '^[a-z_]{1,64}$'),
  project_id uuid,
  revision uuid,
  operation_request_id uuid,
  outcome text not null check (outcome in ('succeeded','rejected')),
  latency_ms integer not null check (latency_ms >= 0),
  created_at timestamptz not null default now()
);

create index mcp_mutation_audit_created on public.mcp_mutation_audit(created_at);
alter table public.mcp_mutation_audit enable row level security;
revoke all on public.mcp_mutation_audit from public, anon, authenticated;
grant select, insert, delete on public.mcp_mutation_audit to service_role;

create function public.mcp_record_mutation(p_request_id uuid, p_actor_id uuid, p_client text,
  p_tool text, p_project_id uuid, p_revision uuid, p_operation_request_id uuid, p_outcome text, p_latency_ms integer)
returns void language sql security invoker set search_path = '' as $$
  insert into public.mcp_mutation_audit (request_id, actor_id, client, tool, project_id, revision,
    operation_request_id, outcome, latency_ms)
    values (p_request_id, p_actor_id, p_client, p_tool, p_project_id, p_revision, p_operation_request_id, p_outcome, p_latency_ms)
    on conflict (request_id) do nothing;

  delete from public.mcp_mutation_audit where request_id in (
    select request_id from public.mcp_mutation_audit where created_at < now() - interval '90 days'
    order by created_at limit 100
  );
$$;

create function public.mcp_mutation_summary(p_days integer)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(grouped)), '[]'::jsonb) from (
    select tool, client, count(*) as calls, count(*) filter (where outcome = 'rejected') as errors,
      round(count(*) filter (where outcome = 'rejected') / count(*)::numeric, 4) as error_rate,
      percentile_disc(0.95) within group (order by latency_ms) as p95_ms
    from public.mcp_mutation_audit where created_at >= now() - make_interval(days => least(greatest(p_days,1),30))
    group by tool, client order by count(*) desc, tool, client limit 250
  ) as grouped;
$$;

revoke all on function public.mcp_record_mutation(uuid,uuid,text,text,uuid,uuid,uuid,text,integer),
  public.mcp_mutation_summary(integer) from public, anon, authenticated;
grant execute on function public.mcp_record_mutation(uuid,uuid,text,text,uuid,uuid,uuid,text,integer),
  public.mcp_mutation_summary(integer) to service_role;
