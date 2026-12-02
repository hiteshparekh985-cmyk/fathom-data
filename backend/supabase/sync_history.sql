-- Sync history: one row per Fathom account per sync, so the app can show when
-- each account was synced, how much came in, and what went wrong.
-- Run once in Supabase dashboard -> SQL Editor, AFTER connections.sql.
-- Safe to run again. Until it is run the app works as before, without history.

create table if not exists public.fathom_sync_runs (
  id                 bigint generated always as identity primary key,
  connection_id      uuid not null references public.fathom_connections (id) on delete cascade,
  started_at         timestamptz not null,
  finished_at        timestamptz not null default now(),
  status             text not null check (status in ('ok', 'failed')),
  recordings_checked integer not null default 0,  -- meetings Fathom listed in this sync
  recordings_new     integer not null default 0,  -- of those, not seen before
  content_fetched    integer not null default 0,  -- transcripts/summaries fetched (OAuth)
  error              text                         -- short reason when status = 'failed'
);

create index if not exists fathom_sync_runs_connection_idx
  on public.fathom_sync_runs (connection_id, started_at desc);

-- Only the Node backend (secret key) may touch this table.
alter table public.fathom_sync_runs enable row level security;
revoke all on table public.fathom_sync_runs from anon, authenticated;
grant select, insert, delete on table public.fathom_sync_runs to service_role;
