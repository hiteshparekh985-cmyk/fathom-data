-- Migration: project changes requested by managers, waiting for an admin.
-- A manager's new project or edit is stored here instead of being applied:
-- client names decide which recordings go to which project, so an
-- unchecked edit could pull other clients' recordings into the manager's
-- project. Nothing changes until an admin approves the request.
-- Run once in Supabase dashboard -> SQL Editor (after 20261203000000_project_members.sql),
-- BEFORE applying the backend code that uses it. Safe to run again.

create table if not exists public.project_changes (
  id           uuid primary key default gen_random_uuid(),
  -- The project to change; NULL = a request for a new project.
  -- Deleting the project also deletes its requests.
  project_id   uuid references public.projects (id) on delete cascade,
  -- The project as it would be after the change.
  name         text not null check (length(trim(name)) between 1 and 120),
  clients      jsonb not null default '[]', -- [{ "name": "...", "aliases": ["..."] }]
  requested_by uuid references auth.users (id) on delete set null,
  requested_at timestamptz not null default now(),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_by   uuid references auth.users (id) on delete set null,
  decided_at   timestamptz
);

-- At most one waiting request per project: a newer one replaces the older.
create unique index if not exists project_changes_one_pending
  on public.project_changes (project_id) where status = 'pending' and project_id is not null;
-- The admin's list of waiting requests, and a manager's own requests.
create index if not exists project_changes_status_idx on public.project_changes (status, requested_at);
create index if not exists project_changes_requested_by_idx on public.project_changes (requested_by);

-- Same model as the other tables: only the Node backend (secret key) may use it.
alter table public.project_changes enable row level security;
revoke all on table public.project_changes from anon, authenticated;
grant select, insert, update, delete on table public.project_changes to service_role;
