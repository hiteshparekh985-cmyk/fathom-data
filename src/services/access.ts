import { supabase } from "../lib/supabase.js";
import { isAdmin } from "../middleware/auth.js";

// Who may see which recordings.
//
// Admins see everything. Everyone else sees only the recordings of projects
// they are a member of (table project_members). A recording with no project
// (unmatched, or waiting for review) could belong to any client, so only
// admins see it. Every route that returns recording data must go through
// these helpers; the MCP server reads through those same routes.

type User = { id: string; app_metadata?: { role?: unknown } };

export type Scope = { all: true } | { all: false; projectIds: string[] };

export async function scopeOf(user: User): Promise<Scope> {
  if (isAdmin(user)) return { all: true };
  const { data, error } = await supabase.from("project_members").select("project_id").eq("user_id", user.id);
  // Failing here must never fall back to "show everything".
  if (error) throw new Error(`Loading project access failed: ${error.message}`);
  return { all: false, projectIds: (data ?? []).map((row) => row.project_id as string) };
}

// True when an admin added this user to at least one project. That counts as
// being let into the app (see requireAllowedEmail).
export async function isProjectMember(userId: string): Promise<boolean> {
  const { count, error } = await supabase
    .from("project_members")
    .select("project_id", { count: "exact", head: true })
    .eq("user_id", userId);
  // Failing here must never let someone in.
  if (error) throw new Error(`Checking project membership failed: ${error.message}`);
  return (count ?? 0) > 0;
}

export const canSee =(scope: Scope, projectId: string | null | undefined): boolean =>
  scope.all || (Boolean(projectId) && scope.projectIds.includes(projectId as string));

// Project ids for a query's .in("project_id", ...). An empty list is replaced
// by an id that never exists, so a user without projects matches nothing
// instead of relying on how an empty filter is sent to the database.
const NO_PROJECT = "00000000-0000-0000-0000-000000000000";
export const visible = (scope: { projectIds: string[] }): string[] =>
  scope.projectIds.length > 0 ? scope.projectIds : [NO_PROJECT];

// A playing video asks for a new chunk every few seconds. Checking the
// database for each one would be wasteful, so a "yes" is remembered for a
// minute: removing someone from a project stops their video within 60 s
// (everything else stops at once).
const ALLOWED_FOR_MS = 60 * 1000;
const allowed = new Map<string, number>();

export async function mayOpenRecording(user: User, recordingId: number): Promise<boolean> {
  if (isAdmin(user)) return true;
  const key = `${user.id}:${recordingId}`;
  if ((allowed.get(key) ?? 0) > Date.now()) return true;

  const [scope, { data, error }] = await Promise.all([
    scopeOf(user),
    supabase.from("recordings").select("project_id").eq("recording_id", recordingId).maybeSingle(),
  ]);
  if (error) throw new Error(`Loading recording failed: ${error.message}`);
  const ok = Boolean(data) && canSee(scope, data?.project_id);
  if (ok) {
    if (allowed.size > 5000) allowed.clear(); // keep memory bounded
    allowed.set(key, Date.now() + ALLOWED_FOR_MS);
  }
  return ok;
}
