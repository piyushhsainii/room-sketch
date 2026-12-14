create table public.mcp_edit_subscriptions (
  id uuid primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  token_id uuid not null references public.mcp_tokens(id) on delete cascade,
  callback_url text not null,
  signing_secret text not null,
  expires_at timestamptz not null
);
create index mcp_edit_subscriptions_project on public.mcp_edit_subscriptions(project_id, expires_at);
alter table public.mcp_edit_subscriptions enable row level security;
revoke all on public.mcp_edit_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.mcp_edit_subscriptions to service_role;
