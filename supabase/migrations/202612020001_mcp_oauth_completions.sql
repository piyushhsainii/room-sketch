-- Browser-only receipts; never expose OAuth codes or tokens through status polling.
create table public.mcp_oauth_completions (
  id text primary key,
  code_hash text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  completed_at timestamptz,
  expires_at timestamptz not null default now() + interval '5 minutes'
);
create index mcp_oauth_completions_expiry on public.mcp_oauth_completions(expires_at);
alter table public.mcp_oauth_completions enable row level security;
revoke all on public.mcp_oauth_completions from public, anon, authenticated;
grant all on public.mcp_oauth_completions to service_role;
