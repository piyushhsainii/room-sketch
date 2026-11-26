alter table public.mcp_export_jobs add column request_id uuid;
alter table public.mcp_export_jobs add column request_hash text;
alter table public.mcp_export_jobs add column snapshot jsonb;
alter table public.mcp_export_jobs add column project_name text;
create unique index mcp_export_request on public.mcp_export_jobs(owner_id, request_id);

create function public.mcp_enqueue_export_v2(
  p_owner uuid, p_project uuid, p_format text, p_floor text, p_daily_quota integer,
  p_request uuid, p_hash text, p_revision text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare existing public.mcp_export_jobs; source jsonb; source_name text; result jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('export:' || p_owner::text, 0));
  select * into existing from public.mcp_export_jobs where owner_id = p_owner and request_id = p_request;
  if found then
    if existing.expires_at <= now() then raise exception 'export_expired'; end if;
    if existing.request_hash is distinct from p_hash then raise exception 'idempotency_mismatch'; end if;
    return jsonb_build_object('job_id', existing.id, 'revision', existing.revision, 'status', existing.status, 'expires_at', existing.expires_at);
  end if;
  select floorplan_editor_state, name into source, source_name from public.projects
    where id = p_project and user_id = p_owner for share;
  if not found then raise exception 'not_found'; end if;
  if source->>'revision' is distinct from p_revision then raise exception 'revision_conflict'; end if;
  result := public.mcp_enqueue_export(p_owner, p_project, p_format, p_floor, p_daily_quota);
  update public.mcp_export_jobs set request_id = p_request, request_hash = p_hash,
    snapshot = source, project_name = source_name where id = (result->>'job_id')::uuid;
  return result;
end;
$$;
revoke all on function public.mcp_enqueue_export_v2(uuid,uuid,text,text,integer,uuid,text,text) from public, anon, authenticated;
grant execute on function public.mcp_enqueue_export_v2(uuid,uuid,text,text,integer,uuid,text,text) to service_role;
