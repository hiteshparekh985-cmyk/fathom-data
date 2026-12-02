import { getSummary, getTranscript, listMeetings, type FathomMeeting } from "../lib/fathom.js";
import { supabase } from "../lib/supabase.js";
import {
  authFor,
  ConnectionExpiredError,
  displayName,
  ensureApiKeyConnections,
  isConfigured,
  identify,
  loadConnections,
  markSynced,
  setStatus,
  type Connection,
} from "./connections.js";
import { describeError, saveRuns, type RunLog } from "./sync-history.js";
import { scheduleMatching } from "./projects.js";

type SyncState = {
  running: boolean;
  // "meetings": copying the list of recordings. "content": fetching transcripts
  // and summaries one recording at a time (OAuth accounts only).
  phase: "meetings" | "content" | null;
  currentAccount: string | null;
  synced: number;
  // How many of those were not in the app before this sync.
  added: number;
  contentDone: number;
  contentTotal: number;
  failedAccounts: string[];
  startedAt: string | null;
  finishedAt: string | null;
  failed: boolean;
};

const idle: SyncState = {
  running: false,
  phase: null,
  currentAccount: null,
  synced: 0,
  added: 0,
  contentDone: 0,
  contentTotal: 0,
  failedAccounts: [],
  startedAt: null,
  finishedAt: null,
  failed: false,
};

// After the first full copy, each sync only asks Fathom for meetings created
// since the last one, minus this overlap in case a meeting appeared late.
const OVERLAP_MS = 24 * 60 * 60 * 1000;
const CONTENT_BATCH = 25;

// Kept in memory: one sync at a time, and the status resets when the server restarts.
let state: SyncState = { ...idle };

export function getSyncState(): SyncState {
  return { ...state, failedAccounts: [...state.failedAccounts] };
}

// Recordings someone is waiting for: their transcript and summary are fetched
// before the rest of the queue.
const priority = new Set<number>();

// Called when a recording without content is opened. Moves it to the front of
// the queue and makes sure a sync is running to fetch it.
export function prioritize(recordingId: number): void {
  if (priority.size < 200) priority.add(recordingId);
  startSync();
}

// Recordings seen for the first time, newest last, so open pages can announce
// them. Kept in memory: after a restart there is simply nothing to announce.
type Arrival = { recordingId: number; connectionId: string; at: number };
const MAX_ARRIVALS = 500;
let arrivals: Arrival[] = [];

function noteArrivals(connectionId: string, recordingIds: number[]): void {
  const at = Date.now();
  arrivals.push(...recordingIds.map((recordingId) => ({ recordingId, connectionId, at })));
  if (arrivals.length > MAX_ARRIVALS) arrivals = arrivals.slice(-MAX_ARRIVALS);
}

// Recordings that arrived after the given moment (milliseconds since 1970).
export function arrivalsSince(since: number): Arrival[] {
  return arrivals.filter((arrival) => arrival.at > since);
}

// Per-account record of the sync in progress, saved as history when it ends.
let logs = new Map<string, RunLog>();

function logOf(connectionId: string): RunLog {
  let log = logs.get(connectionId);
  if (!log) {
    log = { connectionId, startedAt: new Date().toISOString(), checked: 0, added: 0, content: 0, error: null };
    logs.set(connectionId, log);
  }
  return log;
}

// Starts syncing every connected Fathom account. Returns immediately;
// progress is read with getSyncState().
export function startSync(): SyncState {
  if (!state.running) {
    state = { ...idle, failedAccounts: [], running: true, startedAt: new Date().toISOString() };
    void run();
  }
  return getSyncState();
}

async function run() {
  logs = new Map();
  try {
    await ensureApiKeyConnections();
    // Expired connections need the user to reconnect; skip them instead of failing every time.
    let connections = (await loadConnections()).filter((c) => c.connection_status !== "expired" && isConfigured(c));

    // One account at a time. A broken account stops that account only.
    state.phase = "meetings";
    const healthy: Connection[] = [];
    for (const connection of connections) {
      const synced = await attempt(connection, syncMeetings);
      if (synced) healthy.push(synced);
    }

    state.phase = "content";
    connections = healthy.filter((c) => c.auth_type === "oauth");
    state.contentTotal = await countPendingContent(connections);
    // Fathom's limit on these calls is per account, so accounts run side by side.
    await Promise.all(connections.map((connection) => attempt(connection, syncContent)));
  } catch (err) {
    console.error("Fathom sync failed:", err);
    state.failed = true;
  } finally {
    state.running = false;
    state.phase = null;
    state.currentAccount = null;
    state.finishedAt = new Date().toISOString();
    await saveRuns([...logs.values()]);
    // New recordings, and ones whose transcript just arrived, get their project.
    scheduleMatching("new");
  }
}

// Runs one step for one account and records a failure without throwing.
async function attempt(
  connection: Connection,
  step: (connection: Connection) => Promise<Connection>,
): Promise<Connection | null> {
  state.currentAccount = displayName(connection);
  try {
    return await step(connection);
  } catch (err) {
    console.error(`Fathom sync failed for "${displayName(connection)}":`, err);
    state.failedAccounts.push(displayName(connection));
    state.failed = true;
    logOf(connection.id).error = describeError(err);
    // An expired connection was already marked as such by the token refresh.
    if (!(err instanceof ConnectionExpiredError)) {
      await setStatus(connection.id, "error").catch(() => {});
    }
    return null;
  }
}

// Copies the account's list of meetings. API keys get summary and transcript
// in the same request; OAuth tokens may not, so syncContent() fetches those.
async function syncMeetings(original: Connection): Promise<Connection> {
  // May return a different connection when this Fathom account was connected twice.
  const connection = original.fathom_user_email ? original : await identify(original);
  state.currentAccount = displayName(connection);

  const auth = authFor(connection);
  const withContent = connection.auth_type === "api_key";
  const startedAt = new Date().toISOString();
  const createdAfter = connection.last_synced_at
    ? new Date(Date.parse(connection.last_synced_at) - OVERLAP_MS).toISOString()
    : undefined;

  let cursor: string | undefined;
  do {
    const page = await listMeetings(auth, { cursor, withContent, createdAfter });
    if (page.items.length > 0) {
      const rows = page.items.map((meeting) => ({
        ...metadata(meeting),
        connection_id: connection.id,
        ...(withContent ? content(meeting.transcript, meeting.default_summary) : {}),
      }));
      const log = logOf(connection.id);
      log.checked += rows.length;
      const known = await knownIds(rows.map((row) => row.recording_id));
      const fresh = rows.filter((row) => !known.has(row.recording_id));
      log.added += fresh.length;
      state.added += fresh.length;
      noteArrivals(connection.id, fresh.map((row) => row.recording_id));
      const { error } = await supabase.from("recordings").upsert(rows, { onConflict: "recording_id" });
      if (error) throw new Error(`Saving recordings failed: ${error.message}`);
      state.synced += page.items.length;
    }
    cursor = page.next_cursor ?? undefined;
  } while (cursor);

  return markSynced(connection.id, startedAt);
}

// Which of these recordings are already in the database.
async function knownIds(recordingIds: number[]): Promise<Set<number>> {
  const { data, error } = await supabase.from("recordings").select("recording_id").in("recording_id", recordingIds);
  if (error) throw new Error(`Checking for new recordings failed: ${error.message}`);
  return new Set((data ?? []).map((row) => row.recording_id as number));
}

async function countPendingContent(connections: Connection[]): Promise<number> {
  if (connections.length === 0) return 0;
  const { count, error } = await supabase
    .from("recordings")
    .select("recording_id", { count: "exact", head: true })
    .in("connection_id", connections.map((c) => c.id))
    .is("content_synced_at", null);
  if (error) throw new Error(`Counting pending recordings failed: ${error.message}`);
  return count ?? 0;
}

// Fetches transcript and summary for recordings that do not have them yet:
// first the ones someone opened, then newest first. Fathom allows about ten of
// these calls a minute per account, so a large account takes a while. Stopping
// part-way is fine: the next sync continues from there.
async function syncContent(connection: Connection): Promise<Connection> {
  const auth = authFor(connection);
  let queue: number[] = [];

  for (;;) {
    let recordingId = await nextPrioritized(connection.id);
    if (recordingId === null) {
      if (queue.length === 0) queue = await pendingBatch(connection.id);
      const next = queue.shift();
      if (next === undefined) return connection;
      recordingId = next;
    } else {
      queue = queue.filter((id) => id !== recordingId);
    }

    const transcript = await getTranscript(auth, recordingId);
    const summary = await getSummary(auth, recordingId);
    const saved = await supabase.from("recordings").update(content(transcript, summary)).eq("recording_id", recordingId);
    if (saved.error) throw new Error(`Saving transcript failed: ${saved.error.message}`);
    priority.delete(recordingId);
    state.contentDone += 1;
    logOf(connection.id).content += 1;
  }
}

async function pendingBatch(connectionId: string): Promise<number[]> {
  const { data, error } = await supabase
    .from("recordings")
    .select("recording_id")
    .eq("connection_id", connectionId)
    .is("content_synced_at", null)
    .order("recording_start_time", { ascending: false, nullsFirst: false })
    .limit(CONTENT_BATCH);
  if (error) throw new Error(`Loading pending recordings failed: ${error.message}`);
  return (data ?? []).map((row) => row.recording_id as number);
}

// A recording of this account that someone is waiting for, if any.
async function nextPrioritized(connectionId: string): Promise<number | null> {
  if (priority.size === 0) return null;
  const { data, error } = await supabase
    .from("recordings")
    .select("recording_id")
    .in("recording_id", [...priority])
    .eq("connection_id", connectionId)
    .is("content_synced_at", null)
    .limit(1);
  if (error) throw new Error(`Loading pending recordings failed: ${error.message}`);
  return data && data.length > 0 ? (data[0].recording_id as number) : null;
}

function content(transcript: unknown[] | null, summary: FathomMeeting["default_summary"]) {
  return {
    transcript: transcript ?? [],
    summary_template: summary?.template_name ?? null,
    summary_markdown: summary?.markdown_formatted ?? null,
    content_synced_at: new Date().toISOString(),
    // New transcript: the next matching run looks at this recording again.
    project_matched_at: null,
  };
}

function metadata(meeting: FathomMeeting) {
  return {
    recording_id: meeting.recording_id,
    title: meeting.title,
    meeting_title: meeting.meeting_title,
    meeting_type: meeting.meeting_type,
    url: meeting.url,
    share_url: meeting.share_url,
    meeting_url: meeting.meeting_url,
    created_at: meeting.created_at,
    scheduled_start_time: meeting.scheduled_start_time,
    scheduled_end_time: meeting.scheduled_end_time,
    recording_start_time: meeting.recording_start_time,
    recording_end_time: meeting.recording_end_time,
    recorded_by_name: meeting.recorded_by?.name ?? null,
    recorded_by_email: meeting.recorded_by?.email ?? null,
    transcript_language: meeting.transcript_language,
    calendar_invitees: meeting.calendar_invitees ?? [],
    action_items: meeting.action_items ?? [],
    synced_at: new Date().toISOString(),
  };
}
