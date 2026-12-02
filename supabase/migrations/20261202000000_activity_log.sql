-- Migration: activity log. One row per thing someone (or the automatic sync)
-- did in the app: logins, Fathom account changes, invites, projects and
-- clients, recording changes, syncs and server errors. Viewing is not logged.
-- Run once in Supabase dashboard -> SQL Editor, BEFORE applying the backend
-- code that uses it. Safe to run again.

create table if not exists public.activity_log (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default now(),
  -- Who did it. Both NULL for the automatic sync and other system events.
  actor_id     uuid,
  actor_email  text,
  -- What happened, e.g. "project.created", "connection.removed", "auth.login".
  action       text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  -- What it happened to, e.g. ("project", "<uuid>", "Acme website").
  -- The label is a copy of the name at that moment, so it still reads well
  -- after the item is renamed or deleted.
  target_type  text,
  target_id    text,
  target_label text,
  -- Small extra facts, e.g. {"from": "Old name", "to": "New name"}.
  details      jsonb not null default '{}'::jsonb
);

create index if not exists activity_log_at_idx on public.activity_log (at desc, id desc);
create index if not exists activity_log_actor_idx on public.activity_log (actor_email, at desc);
create index if not exists activity_log_action_idx on public.activity_log (action, at desc);

-- Only the Node backend (secret key) may touch this table, and only to add
-- and read rows: history can not be changed or removed from the app.
alter table public.activity_log enable row level security;
revoke all on table public.activity_log from anon, authenticated, service_role;
grant select, insert on table public.activity_log to service_role;

-- Second guard: refuse edits and deletes even if a grant is added later.
create or replace function public.activity_log_add_only()
returns trigger
language plpgsql
as $$
begin
  raise exception 'activity_log is add-only';
end;
$$;

drop trigger if exists activity_log_add_only on public.activity_log;
create trigger activity_log_add_only
  before update or delete on public.activity_log
  for each row execute function public.activity_log_add_only();
