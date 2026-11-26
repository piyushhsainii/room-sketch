create table public.project_revisions (
  project_id uuid not null references public.projects(id) on delete cascade,
  revision text not null,
  parent_revision text,
  source text not null check (source in ('editor', 'mcp')),
  client text,
  request_id uuid,
  summary jsonb not null,
  snapshot jsonb not null,
  sequence bigint generated always as identity,
  created_at timestamptz not null default now(),
  primary key (project_id, revision)
);
create index project_revisions_recent on public.project_revisions(project_id, sequence desc);
alter table public.project_revisions enable row level security;
revoke all on public.project_revisions from public, anon, authenticated;
grant select on public.project_revisions to service_role;

-- Compare entity values by floor and collection. Use a synthetic entry for
-- floor metadata and another for settings outside the floor list.
create function public.project_revision_summary(before_state jsonb, after_state jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  with states(side, doc) as (values (false, before_state), (true, after_state)),
    floors as (
      select side, floor from states cross join lateral jsonb_array_elements(
        case when jsonb_typeof(doc #> '{projectFloorPlan,floors}') = 'array'
          then doc #> '{projectFloorPlan,floors}' else '[]'::jsonb end
      ) as f(floor)
    ),
    entries as (
      select side, floor->>'id' as floor_id, collection as kind, entity->>'id' as id, entity as value
      from floors cross join lateral jsonb_each(
        case when jsonb_typeof(floor->'state') = 'object' then floor->'state' else '{}'::jsonb end
      ) as c(collection, items)
      cross join lateral jsonb_array_elements(case when jsonb_typeof(items) = 'array' then items else '[]'::jsonb end) as e(entity)
      where entity->>'id' is not null and floor->>'id' is not null
      union all
      select side, floor->>'id', 'floor', floor->>'id',
        (floor - 'state'::text) || jsonb_build_object('roomHeight', floor #> '{state,roomHeight}', 'tracingImage', floor #> '{state,tracingImage}')
        from floors where floor->>'id' is not null
      union all
      select side, '', 'settings', '', jsonb_build_object('sceneConfig', doc->'sceneConfig',
        'plan', (doc->'projectFloorPlan') - 'floors'::text, 'legacy', doc->'floorPlanState')
        from states where doc is not null
    ),
    changes as (
      select coalesce(a.floor_id, b.floor_id) as floor_id, coalesce(a.kind, b.kind) as kind,
        coalesce(a.id, b.id) as id,
        case when b.id is null then 'added' when a.id is null then 'removed' else 'modified' end as action
      from (select * from entries where side) a
      full join (select * from entries where not side) b using(floor_id, kind, id)
      where a.value is distinct from b.value
    ),
    capped as (select * from changes order by floor_id, kind, id limit 100)
  select jsonb_build_object('entities', coalesce((select jsonb_agg(to_jsonb(capped)) from capped), '[]'::jsonb),
    'counts', (select jsonb_build_object('added', count(*) filter (where action = 'added'),
      'modified', count(*) filter (where action = 'modified'), 'removed', count(*) filter (where action = 'removed')) from changes),
    'more', (select count(*) > 100 from changes));
$$;

-- The empty string is the history key for an unversioned legacy document.
-- The live document retains its original null/missing revision.
insert into public.project_revisions(project_id, revision, source, summary, snapshot, created_at)
select id, coalesce(floorplan_editor_state->>'revision', ''), 'editor',
  public.project_revision_summary(null, floorplan_editor_state), floorplan_editor_state, updated_at
from public.projects where jsonb_typeof(floorplan_editor_state) = 'object';

create function public.capture_project_revision()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  previous jsonb;
  previous_revision text;
  next_revision text := coalesce(new.floorplan_editor_state->>'revision', '');
  mcp_request text := nullif(current_setting('roomsketch.mcp_request_id', true), '');
begin
  if jsonb_typeof(new.floorplan_editor_state) is distinct from 'object' then return new; end if;
  if tg_op = 'UPDATE' then
    previous := old.floorplan_editor_state;
    if jsonb_typeof(previous) = 'object' then
      previous_revision := coalesce(previous->>'revision', '');
      if previous_revision = next_revision then return new; end if;
    end if;
  end if;
  insert into public.project_revisions(project_id, revision, parent_revision, source, client, request_id, summary, snapshot, created_at)
  values (new.id, next_revision, previous_revision, case when mcp_request is null then 'editor' else 'mcp' end,
    nullif(current_setting('roomsketch.mcp_client', true), ''), mcp_request::uuid,
    public.project_revision_summary(previous, new.floorplan_editor_state), new.floorplan_editor_state, new.updated_at);
  return new;
end;
$$;
revoke all on function public.capture_project_revision() from public, anon, authenticated;
create trigger projects_capture_revision after insert or update of floorplan_editor_state on public.projects
for each row execute function public.capture_project_revision();

alter function public.mcp_write_project(uuid,uuid,text,uuid,boolean,text,text,jsonb,jsonb,jsonb,jsonb,integer)
  rename to mcp_write_project_and_receipt;

create function public.mcp_write_project(
  p_token_id uuid, p_request_id uuid, p_hash text, p_project_id uuid,
  p_create boolean, p_name text, p_base_revision text, p_document jsonb,
  p_scene jsonb, p_config jsonb, p_result jsonb, p_project_limit integer
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare client_name text; result jsonb;
begin
  -- Match the underlying writer's lock order. This serializes cleanup with retries.
  select left(name, 120) into client_name from public.mcp_tokens where id = p_token_id for update;
  delete from public.mcp_operations where token_id = p_token_id and request_id = p_request_id
    and created_at <= now() - interval '24 hours';
  perform set_config('roomsketch.mcp_request_id', p_request_id::text, true);
  perform set_config('roomsketch.mcp_client', coalesce(client_name, ''), true);
  result := public.mcp_write_project_and_receipt(p_token_id, p_request_id, p_hash, p_project_id, p_create,
    p_name, p_base_revision, p_document, p_scene, p_config, p_result, p_project_limit);
  perform set_config('roomsketch.mcp_request_id', '', true);
  perform set_config('roomsketch.mcp_client', '', true);
  return result;
end;
$$;
revoke all on function public.mcp_write_project(uuid,uuid,text,uuid,boolean,text,text,jsonb,jsonb,jsonb,jsonb,integer) from public, anon, authenticated;
grant execute on function public.mcp_write_project(uuid,uuid,text,uuid,boolean,text,text,jsonb,jsonb,jsonb,jsonb,integer) to service_role;

-- Run on a trusted schedule. Retain at least the newest revision of each project.
create function public.cleanup_roomsketch_revisions()
returns void language sql security definer set search_path = '' as $$
  delete from public.mcp_operations where created_at <= now() - interval '24 hours';
  delete from public.project_revisions old
  where old.created_at <= now() - interval '90 days'
    and exists (select 1 from public.project_revisions newer
      where newer.project_id = old.project_id and newer.sequence > old.sequence);
$$;
revoke all on function public.cleanup_roomsketch_revisions() from public, anon, authenticated;
grant execute on function public.cleanup_roomsketch_revisions() to service_role;
