create table public.mcp_catalog_gap_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  opted_out boolean not null
);
create table public.mcp_catalog_gaps (
  project_fingerprint text not null,
  revision uuid not null,
  requirement_key text not null,
  candidate_ids text[] not null,
  status text not null check (status in ('approximated','needs_custom','unsupported')),
  archetype text not null,
  client text not null,
  created_at timestamptz not null default now(),
  primary key (project_fingerprint, revision, requirement_key)
);
alter table public.mcp_catalog_gap_preferences enable row level security;
alter table public.mcp_catalog_gaps enable row level security;
revoke all on public.mcp_catalog_gap_preferences, public.mcp_catalog_gaps from public, anon, authenticated;
grant select, insert, update on public.mcp_catalog_gap_preferences, public.mcp_catalog_gaps to service_role;
create index mcp_catalog_gaps_age on public.mcp_catalog_gaps(created_at);

create function public.mcp_catalog_gap_summary(p_days integer)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(gap)), '[]'::jsonb) from (
    select requirement_key, candidate_ids, status, archetype, count(*)::integer as frequency
      from public.mcp_catalog_gaps where created_at > now() - make_interval(days => least(greatest(p_days, 1), 90))
      group by requirement_key, candidate_ids, status, archetype order by frequency desc, requirement_key limit 100
  ) gap;
$$;

create function public.cleanup_roomsketch_catalog_gaps()
returns void language sql security definer set search_path = '' as $$
  delete from public.mcp_catalog_gaps where created_at <= now() - interval '90 days';
$$;
revoke all on function public.mcp_catalog_gap_summary(integer), public.cleanup_roomsketch_catalog_gaps() from public, anon, authenticated;
grant execute on function public.mcp_catalog_gap_summary(integer), public.cleanup_roomsketch_catalog_gaps() to service_role;
