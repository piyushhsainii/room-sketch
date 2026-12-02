alter table public.agent_run_events
  add column observed_summary jsonb check (jsonb_typeof(observed_summary) = 'object' and octet_length(observed_summary::text) <= 8192),
  add column decision_summary text check (char_length(decision_summary) <= 600);

create function public.agent_run_event_with_summary(
  p_run uuid, p_owner uuid, p_phase text, p_key text, p_checkpoint integer,
  p_revision text, p_project uuid, p_summary jsonb, p_decision text
) returns public.agent_runs language plpgsql security definer set search_path = '' as $body$
declare
  previous_sequence bigint;
  result public.agent_runs;
begin
  select sequence into previous_sequence from public.agent_runs
    where id = p_run and owner_id = p_owner for update;
  if not found then raise exception 'run_not_found'; end if;
  result := public.agent_run_event(p_run, p_owner, p_phase, p_key, p_checkpoint, p_revision, p_project);
  if result.sequence > previous_sequence then
    update public.agent_run_events set observed_summary = p_summary, decision_summary = p_decision
      where run_id = p_run and sequence = result.sequence;
  end if;
  return result;
end;
$body$;
revoke all on function public.agent_run_event_with_summary(uuid,uuid,text,text,integer,text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.agent_run_event_with_summary(uuid,uuid,text,text,integer,text,uuid,jsonb,text) to service_role;
