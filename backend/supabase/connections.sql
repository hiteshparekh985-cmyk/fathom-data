-- Multi-account Fathom support. Run once in Supabase dashboard -> SQL Editor,
-- AFTER recordings.sql. Safe to run again.

-- 1. Connected Fathom accounts ------------------------------------------------
-- auth_type 'oauth'   : connected with the "Connect Fathom Account" button.
--                       Tokens are stored encrypted (AES-256-GCM) by the backend.
-- auth_type 'api_key' : an account listed in FATHOM_ACCOUNTS in backend/.env.
--                       The key itself stays in .env and is never stored here.
create table if not exists public.fathom_connections (
  id                uuid primary key default gen_random_uuid(),
  auth_type         text not null check (auth_type in ('oauth', 'api_key')),
  label             text,                 -- name from FATHOM_ACCOUNTS (api_key only)
  fathom_user_email text,                 -- detected from the account's own recordings
  fathom_user_name  text,
  access_token      text,                 -- encrypted
  refresh_token     text,                 -- encrypted
  expires_at        timestamptz,
  connection_status text not null default 'active'
                    check (connection_status in ('active', 'expired', 'error')),
  connected_by      uuid references auth.users (id) on delete set null,
  last_synced_at    timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- One row per .env account name, and one OAuth connection per Fathom email.
create unique index if not exists fathom_connections_api_key_label_idx
  on public.fathom_connections (label) where auth_type = 'api_key';
create unique index if not exists fathom_connections_oauth_email_idx
  on public.fathom_connections (lower(fathom_user_email))
  where auth_type = 'oauth' and fathom_user_email is not null;

-- Only the Node backend (secret key) may touch this table.
alter table public.fathom_connections enable row level security;
revoke all on table public.fathom_connections from anon, authenticated;
grant select, insert, update, delete on table public.fathom_connections to service_role;

-- 2. Link recordings to the account they came from ----------------------------
-- Disconnecting an account removes its recordings from this app (not from Fathom).
alter table public.recordings
  add column if not exists connection_id uuid
  references public.fathom_connections (id) on delete cascade;

-- When the transcript and summary were last fetched. NULL = not fetched yet
-- (OAuth accounts get them one recording at a time, after the list).
alter table public.recordings add column if not exists content_synced_at timestamptz;

update public.recordings
  set content_synced_at = synced_at
  where content_synced_at is null
    and (jsonb_array_length(transcript) > 0 or summary_markdown is not null);

-- Kept up to date by Postgres, so the list can filter without reading transcripts.
alter table public.recordings
  add column if not exists has_transcript boolean
  generated always as (jsonb_array_length(transcript) > 0) stored;
alter table public.recordings
  add column if not exists has_summary boolean
  generated always as (summary_markdown is not null and summary_markdown <> '') stored;

create index if not exists recordings_connection_idx
  on public.recordings (connection_id);
create index if not exists recordings_recorded_by_idx
  on public.recordings (lower(recorded_by_email), recording_start_time desc);

-- 3. Names of the people who spoke, taken from the transcript ------------------
create or replace function public.recording_speakers(transcript jsonb)
returns jsonb
language sql
immutable
set search_path = pg_catalog
as $$
  select coalesce(jsonb_agg(distinct name), '[]'::jsonb)
  from (
    select line -> 'speaker' ->> 'display_name' as name
    from jsonb_array_elements(transcript) as line
  ) as names
  where name is not null and name <> '';
$$;

revoke all on function public.recording_speakers(jsonb) from public, anon, authenticated;
grant execute on function public.recording_speakers(jsonb) to service_role;

alter table public.recordings
  add column if not exists speakers jsonb
  generated always as (public.recording_speakers(transcript)) stored;
