-- Migration: projects, their clients, and the project each recording belongs to.
-- Run once in Supabase dashboard -> SQL Editor (after recordings.sql and
-- connections.sql), BEFORE applying the backend code that uses it. Safe to run again.

create table if not exists public.projects (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now()
);
create unique index if not exists projects_name_key on public.projects (lower(name));

create table if not exists public.project_clients (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 120),
  -- Other spellings of the client's name, e.g. {"Oscar Sanchez"}.
  aliases    text[] not null default '{}',
  created_at timestamptz not null default now()
);
create unique index if not exists project_clients_name_key
  on public.project_clients (project_id, lower(name));

-- Which project a recording belongs to, and how that was decided:
--   auto        a client spoke in the call or was invited to it
--   unsure      a client was only mentioned in the transcript
--   review      two projects matched equally; someone has to choose
--   manual      chosen by hand; automatic matching never changes it
--   unassigned  nothing matched
-- client_ids: the matched clients of that project (of both projects for "review").
-- project_matched_at: NULL = match again (new recording, or its transcript changed).
alter table public.recordings
  add column if not exists project_id uuid references public.projects (id) on delete set null;
alter table public.recordings
  add column if not exists project_status text not null default 'unassigned';
alter table public.recordings
  add column if not exists client_ids uuid[] not null default '{}';
alter table public.recordings
  add column if not exists project_matched_at timestamptz;

do $$
begin
  alter table public.recordings add constraint recordings_project_status_check
    check (project_status in ('auto', 'unsure', 'review', 'manual', 'unassigned'));
exception when duplicate_object then null;
end;
$$;

create index if not exists recordings_project_idx
  on public.recordings (project_id, recording_start_time desc);
create index if not exists recordings_project_status_idx
  on public.recordings (project_status);
create index if not exists recordings_client_ids_idx
  on public.recordings using gin (client_ids);

-- Same model as the other tables: only the Node backend (secret key) may use them.
alter table public.projects enable row level security;
alter table public.project_clients enable row level security;
revoke all on table public.projects, public.project_clients from anon, authenticated;
grant select, insert, update, delete on table public.projects, public.project_clients to service_role;
