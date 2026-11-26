-- Approval binds a browser-authenticated owner to one exact signed proposal.
create table public.mcp_custom_object_approvals (
  id uuid primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  token_id uuid not null references public.mcp_tokens(id) on delete cascade,
  proposal_hash text not null check (proposal_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  approved_at timestamptz not null default now(),
  consumed_at timestamptz
);
create index mcp_custom_object_approvals_expiry on public.mcp_custom_object_approvals(expires_at);

create table public.project_custom_objects (
  id uuid primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  library_id uuid not null,
  version integer not null default 1 check (version > 0),
  spec jsonb not null check (octet_length(spec::text) <= 16384),
  glb bytea not null check (octet_length(glb) between 32 and 262144),
  triangle_count integer not null check (triangle_count between 1 and 20000),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (project_id, library_id, version)
);
create index project_custom_objects_project_id on public.project_custom_objects(project_id, id);

alter table public.mcp_custom_object_approvals enable row level security;
alter table public.project_custom_objects enable row level security;
revoke all on public.mcp_custom_object_approvals, public.project_custom_objects from public, anon, authenticated;
grant all on public.mcp_custom_object_approvals, public.project_custom_objects to service_role;

create function public.mcp_approve_custom_object(p_id uuid, p_project_id uuid, p_user_id uuid,
  p_token_id uuid, p_proposal_hash text, p_expires_at timestamptz) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  if p_expires_at <= now() or p_expires_at > now() + interval '15 minutes' then return false; end if;
  if not exists (select 1 from public.projects where id = p_project_id and user_id = p_user_id) then return false; end if;
  if not exists (select 1 from public.mcp_tokens where id = p_token_id and user_id = p_user_id
      and revoked_at is null and expires_at > now() and 'projects:write' = any(scopes)
      and (project_ids is null or p_project_id = any(project_ids))) then return false; end if;
  delete from public.mcp_custom_object_approvals where project_id = p_project_id and expires_at < now() - interval '1 day';
  insert into public.mcp_custom_object_approvals(id, project_id, token_id, proposal_hash, expires_at)
    values (p_id, p_project_id, p_token_id, p_proposal_hash, p_expires_at) on conflict (id) do nothing;
  return exists (select 1 from public.mcp_custom_object_approvals where id = p_id and project_id = p_project_id
    and token_id = p_token_id and proposal_hash = p_proposal_hash);
end;
$$;

create function public.mcp_create_custom_object(p_id uuid, p_project_id uuid, p_user_id uuid, p_token_id uuid,
  p_proposal_hash text, p_spec jsonb, p_glb bytea, p_triangle_count integer, p_replaces_id uuid default null) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  approval public.mcp_custom_object_approvals%rowtype;
  previous public.project_custom_objects%rowtype;
  next_version integer := 1;
  target_library uuid := p_id;
begin
  perform 1 from public.mcp_tokens where id = p_token_id and user_id = p_user_id
    and revoked_at is null and expires_at > now() and 'projects:write' = any(scopes)
    and (project_ids is null or p_project_id = any(project_ids)) for share;
  if not found then raise exception 'unauthorized'; end if;
  perform 1 from public.projects where id = p_project_id and user_id = p_user_id for update;
  if not found then raise exception 'not_found'; end if;
  select * into approval from public.mcp_custom_object_approvals where id = p_id and project_id = p_project_id
    and token_id = p_token_id and proposal_hash = p_proposal_hash and expires_at > now() for update;
  if not found then raise exception 'approval_required'; end if;
  if approval.consumed_at is not null then
    select version, library_id into next_version, target_library from public.project_custom_objects where id = p_id and project_id = p_project_id;
    return jsonb_build_object('asset_id', 'custom-' || p_id::text, 'library_id', target_library, 'version', next_version, 'replayed', true);
  end if;
  if (select count(*) from public.project_custom_objects where project_id = p_project_id) >= 320 then
    raise exception 'custom_asset_limit';
  end if;
  if p_replaces_id is not null then
    select * into previous from public.project_custom_objects where id = p_replaces_id and project_id = p_project_id and archived_at is null;
    if not found then raise exception 'not_found'; end if;
    if exists (select 1 from public.project_custom_objects where project_id = p_project_id and library_id = previous.library_id
        and version > previous.version) then raise exception 'custom_asset_changed'; end if;
    if previous.version >= 10 then raise exception 'custom_asset_limit'; end if;
    next_version := previous.version + 1;
    target_library := previous.library_id;
  elsif (select count(distinct library_id) from public.project_custom_objects where project_id = p_project_id and archived_at is null) >= 32 then
    raise exception 'custom_asset_limit';
  end if;
  insert into public.project_custom_objects(id, project_id, library_id, version, spec, glb, triangle_count)
    values (p_id, p_project_id, target_library, next_version, p_spec, p_glb, p_triangle_count);
  update public.mcp_custom_object_approvals set consumed_at = now() where id = p_id;
  return jsonb_build_object('asset_id', 'custom-' || p_id::text, 'library_id', target_library, 'version', next_version, 'replayed', false);
end;
$$;

create function public.mcp_archive_custom_object(p_id uuid, p_project_id uuid, p_user_id uuid, p_token_id uuid) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare asset public.project_custom_objects%rowtype;
begin
  perform 1 from public.mcp_tokens where id = p_token_id and user_id = p_user_id
    and revoked_at is null and expires_at > now() and 'projects:write' = any(scopes)
    and (project_ids is null or p_project_id = any(project_ids)) for share;
  if not found then raise exception 'unauthorized'; end if;
  perform 1 from public.projects where id = p_project_id and user_id = p_user_id for update;
  if not found then raise exception 'not_found'; end if;
  select * into asset from public.project_custom_objects where id = p_id and project_id = p_project_id;
  if not found then raise exception 'not_found'; end if;
  if exists (select 1 from public.project_custom_objects where project_id = p_project_id and library_id = asset.library_id
      and version > asset.version) then raise exception 'custom_asset_changed'; end if;
  update public.project_custom_objects set archived_at = now() where project_id = p_project_id
    and library_id = asset.library_id and archived_at is null;
  return jsonb_build_object('asset_id', 'custom-' || p_id::text, 'archived', true, 'replayed', asset.archived_at is not null);
end;
$$;

revoke execute on function public.mcp_approve_custom_object(uuid, uuid, uuid, uuid, text, timestamptz),
  public.mcp_create_custom_object(uuid, uuid, uuid, uuid, text, jsonb, bytea, integer, uuid),
  public.mcp_archive_custom_object(uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.mcp_approve_custom_object(uuid, uuid, uuid, uuid, text, timestamptz),
  public.mcp_create_custom_object(uuid, uuid, uuid, uuid, text, jsonb, bytea, integer, uuid),
  public.mcp_archive_custom_object(uuid, uuid, uuid, uuid) to service_role;
