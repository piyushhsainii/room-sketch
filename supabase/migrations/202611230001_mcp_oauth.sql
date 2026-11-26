alter table public.mcp_tokens
  add column oauth_client_id text,
  add column oauth_resource text;

create table public.mcp_oauth_codes (
  code_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  name text not null,
  redirect_uri text not null,
  code_challenge text not null,
  resource text not null,
  scopes text[] not null,
  expires_at timestamptz not null default now() + interval '2 minutes'
);
create index mcp_oauth_codes_expiry on public.mcp_oauth_codes(expires_at);
alter table public.mcp_oauth_codes enable row level security;
revoke all on public.mcp_oauth_codes from public, anon, authenticated;
grant all on public.mcp_oauth_codes to service_role;

create function public.mcp_exchange_code(
  p_code_hash text, p_client_id text, p_redirect_uri text, p_challenge text,
  p_resource text, p_token_hash text
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare grant_record public.mcp_oauth_codes;
begin
  delete from public.mcp_oauth_codes
    where code_hash = p_code_hash and client_id = p_client_id
      and redirect_uri = p_redirect_uri and code_challenge = p_challenge
      and resource = p_resource and expires_at > now()
    returning * into grant_record;
  if not found then return null; end if;

  perform pg_advisory_xact_lock(hashtextextended('mcp-oauth:' || grant_record.user_id::text, 0));
  if (select count(*) from public.mcp_tokens
      where user_id = grant_record.user_id and revoked_at is null and expires_at > now()) >= 20 then
    return jsonb_build_object('limited', true);
  end if;
  insert into public.mcp_tokens (user_id, name, token_hash, scopes, expires_at, oauth_client_id, oauth_resource)
    values (grant_record.user_id, grant_record.name, p_token_hash, grant_record.scopes,
      now() + interval '30 days', p_client_id, p_resource);
  return jsonb_build_object('scopes', grant_record.scopes);
end;
$$;
revoke all on function public.mcp_exchange_code(text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.mcp_exchange_code(text,text,text,text,text,text) to service_role;

create or replace function public.mcp_authenticate(p_hash text) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare t public.mcp_tokens;
begin
  select * into t from public.mcp_tokens where token_hash = p_hash for update;
  if not found or t.revoked_at is not null or t.expires_at <= now() then return null; end if;
  if t.rate_window <= now() - interval '1 minute' then t.rate_count := 0; t.rate_window := now(); end if;
  if t.rate_count >= 120 then return jsonb_build_object('rate_limited', true); end if;
  update public.mcp_tokens set rate_count = t.rate_count + 1, rate_window = t.rate_window, last_used_at = now() where id = t.id;
  return jsonb_build_object('id',t.id,'user_id',t.user_id,'scopes',t.scopes,
    'project_ids',t.project_ids,'oauth_resource',t.oauth_resource);
end;
$$;
