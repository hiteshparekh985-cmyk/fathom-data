-- Lets the recordings search find the people on a call.
--
-- Calls with a placeholder title ("Impromptu Google Meet Meeting") are shown
-- under the names of their speakers, but the search only looked at the stored
-- title. This adds the speaker names as plain text, kept up to date by the
-- database itself, so the search can match them too.
--
-- Run once in the Supabase SQL editor. Safe to run again.

alter table public.recordings
  add column if not exists speakers_text text
  generated always as (public.recording_speakers(transcript)::text) stored;
