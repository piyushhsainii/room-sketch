create table public.mcp_oauth_clients (
  id text primary key,
  client_name text,
  redirect_uris text[] not null,
  created_at timestamptz not null default now()
);

create table public.mcp_oauth_registration_windows (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 1,
  primary key (key, window_start)
);
create index mcp_oauth_registration_window_expiry on public.mcp_oauth_registration_windows(window_start);

create table public.mcp_oauth_metadata_cache (
  id text primary key,
  document jsonb not null,
  expires_at timestamptz not null
);
create index mcp_oauth_metadata_expiry on public.mcp_oauth_metadata_cache(expires_at);

alter table public.mcp_oauth_clients enable row level security;
alter table public.mcp_oauth_registration_windows enable row level security;
alter table public.mcp_oauth_metadata_cache enable row level security;
revoke all on public.mcp_oauth_clients, public.mcp_oauth_registration_windows, public.mcp_oauth_metadata_cache from public, anon, authenticated;
grant all on public.mcp_oauth_clients, public.mcp_oauth_registration_windows, public.mcp_oauth_metadata_cache to service_role;

alter table public.mcp_tokens add column oauth_refresh_hash text unique,
  add column oauth_refresh_expires_at timestamptz;

create table public.mcp_oauth_used_refresh_tokens (
  token_hash text primary key,
  connection_id uuid not null references public.mcp_tokens(id) on delete cascade,
  expires_at timestamptz not null
);
create index mcp_oauth_used_refresh_expiry on public.mcp_oauth_used_refresh_tokens(expires_at);
alter table public.mcp_oauth_used_refresh_tokens enable row level security;
revoke all on public.mcp_oauth_used_refresh_tokens from public, anon, authenticated;
grant all on public.mcp_oauth_used_refresh_tokens to service_role;

create function public.mcp_register_oauth_client(p_id text, p_name text, p_redirects text[], p_bucket text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare window_time timestamptz := date_trunc('hour', now()) + interval '5 minutes' * floor(extract(minute from now()) / 5);
declare registrations integer;
begin
  insert into public.mcp_oauth_registration_windows as w (key, window_start) values ('ip:' || p_bucket, window_time)
    on conflict (key, window_start) do update set count = w.count + 1 where w.count < 15
    returning count into registrations;
  if not found then raise exception using errcode = 'P0429', message = 'OAuth registration limit'; end if;

  insert into public.mcp_oauth_registration_windows as w (key, window_start) values ('global', window_time)
    on conflict (key, window_start) do update set count = w.count + 1 where w.count < 240
    returning count into registrations;
  if not found then raise exception using errcode = 'P0429', message = 'OAuth registration limit'; end if;

  insert into public.mcp_oauth_clients (id, client_name, redirect_uris) values (p_id, p_name, p_redirects);
  delete from public.mcp_oauth_registration_windows where window_start < now() - interval '1 hour';
  delete from public.mcp_oauth_metadata_cache where expires_at <= now();
  delete from public.mcp_oauth_codes where expires_at <= now();
  delete from public.mcp_oauth_used_refresh_tokens where expires_at <= now();
  update public.mcp_tokens set oauth_refresh_hash = null
    where oauth_refresh_hash is not null and oauth_refresh_expires_at <= now();
  return true;
exception when sqlstate 'P0429' then
  return false;
end;
$$;

create function public.mcp_exchange_connector_code(
  p_code_hash text, p_client_id text, p_redirect_uri text, p_challenge text,
  p_resource text, p_token_hash text, p_refresh_hash text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare grant_record public.mcp_oauth_codes;
begin
  delete from public.mcp_oauth_codes where code_hash = p_code_hash and client_id = p_client_id
    and redirect_uri = p_redirect_uri and code_challenge = p_challenge and resource = p_resource and expires_at > now()
    returning * into grant_record;
  if not found then return null; end if;

  perform pg_advisory_xact_lock(hashtextextended('mcp-oauth:' || grant_record.user_id::text, 0));
  if (select count(*) from public.mcp_tokens where user_id = grant_record.user_id and revoked_at is null
      and greatest(expires_at, oauth_refresh_expires_at) > now()) >= 20 then
    return jsonb_build_object('limited', true);
  end if;
  insert into public.mcp_tokens (user_id, name, token_hash, scopes, expires_at, oauth_client_id, oauth_resource,
    oauth_refresh_hash, oauth_refresh_expires_at)
    values (grant_record.user_id, grant_record.name, p_token_hash, grant_record.scopes, now() + interval '1 hour',
      p_client_id, p_resource, p_refresh_hash, now() + interval '30 days');
  return jsonb_build_object('scopes', grant_record.scopes);
end;
$$;

create function public.mcp_rotate_oauth_refresh(
  p_client_id text, p_resource text, p_refresh_hash text, p_new_refresh_hash text, p_token_hash text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare token_scopes text[];
declare connection_id uuid;
declare connection_expiry timestamptz;
declare access_expiry timestamptz;
begin
  update public.mcp_tokens set token_hash = p_token_hash, oauth_refresh_hash = p_new_refresh_hash,
    expires_at = least(now() + interval '1 hour', oauth_refresh_expires_at)
    where oauth_client_id = p_client_id and oauth_resource = p_resource and oauth_refresh_hash = p_refresh_hash
      and oauth_refresh_expires_at > now() + interval '1 second' and revoked_at is null
    returning id, oauth_refresh_expires_at, expires_at, scopes into connection_id, connection_expiry, access_expiry, token_scopes;
  if not found then
    -- Both parties use the same public client ID. A replay revokes the entire connection.
    update public.mcp_tokens as connection set revoked_at = now(), oauth_refresh_hash = null
      from public.mcp_oauth_used_refresh_tokens as used
      where used.token_hash = p_refresh_hash and used.connection_id = connection.id and used.expires_at > now()
        and connection.oauth_client_id = p_client_id and connection.oauth_resource = p_resource and connection.revoked_at is null;
    return null;
  end if;
  insert into public.mcp_oauth_used_refresh_tokens (token_hash, connection_id, expires_at)
    values (p_refresh_hash, connection_id, connection_expiry);
  return jsonb_build_object('scopes', token_scopes, 'expires_in', floor(extract(epoch from (access_expiry - now()))));
end;
$$;

create function public.mcp_revoke_oauth_credential(p_client_id text, p_resource text, p_hash text)
returns void language sql security invoker set search_path = '' as $$
  update public.mcp_tokens set revoked_at = now(), oauth_refresh_hash = null
    where oauth_client_id = p_client_id and oauth_resource = p_resource and revoked_at is null
      and (token_hash = p_hash or oauth_refresh_hash = p_hash);
$$;

revoke all on function public.mcp_register_oauth_client(text,text,text[],text),
  public.mcp_exchange_connector_code(text,text,text,text,text,text,text),
  public.mcp_rotate_oauth_refresh(text,text,text,text,text), public.mcp_revoke_oauth_credential(text,text,text)
  from public, anon, authenticated;
grant execute on function public.mcp_register_oauth_client(text,text,text[],text),
  public.mcp_exchange_connector_code(text,text,text,text,text,text,text),
  public.mcp_rotate_oauth_refresh(text,text,text,text,text), public.mcp_revoke_oauth_credential(text,text,text)
  to service_role;
