import { supabase } from "../lib/supabase.js";
import { logActivity } from "./activity.js";

const TABLE = "fathom_sync_runs";
const KEEP_DAYS = 30;
// Postgres / PostgREST codes for "that table does not exist":
// supabase/sync_history.sql has not been run yet.
const MISSING_TABLE_CODES = ["42P01", "PGRST205"];

// What happened to one account during one sync.
export type RunLog = {
  connectionId: string;
  startedAt: string;
  checked: number;
  added: number;
  content: number;
  error: string | null;
};

export type SyncRun = {
  startedAt: string;
  finishedAt: string;
  status: "ok" | "failed";
  recordingsChecked: number;
  recordingsNew: number;
  contentFetched: number;
  error: string | null;
};

type Row = {
  connection_id: string;
  started_at: string;
  finished_at: string;
  status: "ok" | "failed";
  recordings_checked: number;
  recordings_new: number;
  content_fetched: number;
  error: string | null;
};

const toRun = (row: Row): SyncRun => ({
  startedAt: row.started_at,
  finishedAt: row.finished_at,
  status: row.status,
  recordingsChecked: row.recordings_checked,
  recordingsNew: row.recordings_new,
  contentFetched: row.content_fetched,
  error: row.error,
});

// A short reason that is safe to show: one line, no stack.
export function describeError(err: unknown): string {
  const message = err instanceof Error ? err.message : "Unknown error";
  return message.replace(/\s+/g, " ").slice(0, 300);
}

// Saves the outcome of a sync. History is a convenience: failing to save it
// (for example before the table exists) must never fail the sync itself.
export async function saveRuns(logs: RunLog[]): Promise<void> {
  // A quiet run that found nothing new is not worth a row every half hour.
  // Failures always are.
  const worth = logs.filter((log) => log.error || log.added > 0 || log.content > 0);
  // Only failed syncs go to the activity log; successful ones are in the sync history.
  void logSyncActivity(worth.filter((log) => log.error));
  try {
    if (worth.length > 0) {
      const { error } = await supabase.from(TABLE).insert(
        worth.map((log) => ({
          connection_id: log.connectionId,
          started_at: log.startedAt,
          status: log.error ? "failed" : "ok",
          recordings_checked: log.checked,
          recordings_new: log.added,
          content_fetched: log.content,
          error: log.error,
        })),
      );
      if (error) {
        if (!MISSING_TABLE_CODES.includes(error.code)) console.error("Saving sync history failed:", error.message);
        return;
      }
      const cutoff = new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
      await supabase.from(TABLE).delete().lt("started_at", cutoff);
    }
  } catch (err) {
    console.error("Saving sync history failed:", err);
  }
}

// The same outcomes in the activity log, which keeps them for good and also
// after the account is removed. Done by the app itself, so no actor.
async function logSyncActivity(worth: RunLog[]): Promise<void> {
  if (worth.length === 0) return;
  try {
    const { data } = await supabase
      .from("fathom_connections")
      .select("id,fathom_user_email,label")
      .in("id", worth.map((log) => log.connectionId));
    const names = new Map((data ?? []).map((row) => [row.id as string, (row.fathom_user_email ?? row.label ?? null) as string | null]));
    for (const log of worth) {
      logActivity(
        null,
        "sync.failed",
        { type: "connection", id: log.connectionId, label: names.get(log.connectionId) ?? null },
        { checked: log.checked, new: log.added, content: log.content, ...(log.error ? { error: log.error } : {}) },
      );
    }
  } catch (err) {
    console.error("Logging sync activity failed:", err);
  }
}

// Latest runs of one account, newest first. null = the table does not exist yet.
export async function loadRuns(connectionId: string, limit = 20): Promise<SyncRun[] | null> {
  const { data, error } = await supabase
    .from(TABLE)
    .select("*")
    .eq("connection_id", connectionId)
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) {
    if (MISSING_TABLE_CODES.includes(error.code)) return null;
    throw new Error(`Loading sync history failed: ${error.message}`);
  }
  return (data as Row[]).map(toRun);
}

// The most recent run of each given account, to show its last error.
// Empty when the table does not exist yet.
export async function loadLatestRuns(connectionIds: string[]): Promise<Map<string, SyncRun>> {
  const latest = new Map<string, SyncRun>();
  await Promise.all(
    connectionIds.map(async (id) => {
      const runs = await loadRuns(id, 1);
      if (runs && runs.length > 0) latest.set(id, runs[0]);
    }),
  );
  return latest;
}
