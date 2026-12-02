-- Fathom recordings. Run once in Supabase dashboard -> SQL Editor.
-- Safe to run again.

create table if not exists public.recordings (
  recording_id         bigint primary key,          -- Fathom's id
  title                text,
  meeting_title        text,                        -- calendar event title
  meeting_type         text,
  url                  text,                        -- Fathom page for the owner
  share_url            text,                        -- Fathom share link
  meeting_url          text,                        -- Zoom / Meet / Teams link
  created_at           timestamptz,                 -- when Fathom created it
  scheduled_start_time timestamptz,
  scheduled_end_time   timestamptz,
  recording_start_time timestamptz,
  recording_end_time   timestamptz,
  recorded_by_name     text,
  recorded_by_email    text,
  transcript_language  text,
  calendar_invitees    jsonb not null default '[]',
  summary_template     text,
  summary_markdown     text,
  transcript           jsonb not null default '[]', -- [{ speaker, text, timestamp }]
  action_items         jsonb not null default '[]',
  synced_at            timestamptz not null default now()
);

create index if not exists recordings_start_time_idx
  on public.recordings (recording_start_time desc);

-- Only the Node backend (secret key) may read or write this table.
-- RLS on with no policies blocks the publishable key completely.
alter table public.recordings enable row level security;
revoke all on table public.recordings from anon, authenticated;
-- New Supabase projects do not give API roles access to new tables automatically.
grant select, insert, update, delete on table public.recordings to service_role;
