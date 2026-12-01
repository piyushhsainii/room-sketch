-- Concurrent chats and network retries may submit the same refresh credential.
-- Accept only the identical derived replacement for 30 seconds; later replay
-- still revokes the connection. No plaintext credentials are persisted.
alter table public.mcp_oauth_used_refresh_tokens
  add column consumed_at timestamptz not null default now();

create or replace function public.mcp_rotate_oauth_refresh(
  p_client_id text, p_resource text, p_refresh_hash text, p_new_refresh_hash text, p_token_hash text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare token_scopes text[];
declare connection_id uuid;
declare connection_expiry timestamptz;
declare access_expiry timestamptz;
begin
  -- Serialize both rotations and retries for a client/resource across instances.
  perform pg_advisory_xact_lock(hashtextextended('mcp-refresh:' || p_client_id || ':' || p_resource, 0));
  update public.mcp_tokens set token_hash = p_token_hash, oauth_refresh_hash = p_new_refresh_hash,
    expires_at = least(now() + interval '1 hour', oauth_refresh_expires_at)
    where oauth_client_id = p_client_id and oauth_resource = p_resource and oauth_refresh_hash = p_refresh_hash
      and oauth_refresh_expires_at > now() + interval '1 second' and revoked_at is null
    returning id, oauth_refresh_expires_at, expires_at, scopes into connection_id, connection_expiry, access_expiry, token_scopes;
  if not found then
    select connection.scopes, connection.expires_at into token_scopes, access_expiry
      from public.mcp_tokens as connection
      join public.mcp_oauth_used_refresh_tokens as used on used.connection_id = connection.id
      where used.token_hash = p_refresh_hash and used.consumed_at > now() - interval '30 seconds'
        and used.expires_at > now() and connection.oauth_client_id = p_client_id
        and connection.oauth_resource = p_resource and connection.revoked_at is null
        and connection.oauth_refresh_hash = p_new_refresh_hash and connection.token_hash = p_token_hash
        and connection.expires_at > now() + interval '1 second'
        and connection.oauth_refresh_expires_at > now() + interval '1 second';
    if found then
      return jsonb_build_object('scopes', token_scopes, 'expires_in', floor(extract(epoch from (access_expiry - now()))));
    end if;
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
