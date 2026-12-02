-- Migration: which users may see which projects' recordings.
-- Admins see everything; every other user sees only the recordings of the
-- projects they are listed in here (deny by default).
-- Run once in Supabase dashboard -> SQL Editor (after 20261201000000_projects_and_clients.sql),
-- BEFORE applying the backend code that uses it. Safe to run again.

create table if not exists public.project_members (
  project_id uuid not null references public.projects (id) on delete cascade,
  -- Deleting a user in Supabase also removes their access.
  user_id    uuid not null references auth.users (id) on delete cascade,
  -- The admin who gave the access, for the record.
  added_by   uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

-- Every request of a non-admin looks up "my projects" by user.
create index if not exists project_members_user_idx on public.project_members (user_id);

-- Same model as the other tables: only the Node backend (secret key) may use it.
alter table public.project_members enable row level security;
revoke all on table public.project_members from anon, authenticated;
grant select, insert, delete on table public.project_members to service_role;
