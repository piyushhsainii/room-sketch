alter table public.projects
  add column if not exists archived boolean not null default false,
  add column if not exists archived_at timestamptz;

create index if not exists projects_active_user_updated
  on public.projects(user_id, updated_at desc) where archived = false;
