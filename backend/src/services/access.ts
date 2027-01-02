import { supabase } from "../lib/supabase.js";
import { isAdmin, isManager } from "../middleware/auth.js";

// Who may see which recordings.
//
// Admins see everything. Everyone else sees only the recordings of projects
// they are a member of (table project_members). A recording with no project
// (unmatched, or waiting for review) could belong to any client, so only
// admins and managers (who help sort them) see it. Every route that returns recording data must go through
// these helpers; the MCP server reads through those same routes.

type User = { id: string; app_metadata?: { role?: unknown } };

// No project got this recording: nothing found, or two matched equally.
export const UNSORTED = ["unassigned", "review"];
type Placed = { project_id?: string | null; project_status?: string | null; client_ids?: string[] | null };
// A call marked "No client" counts too, so a manager can open it and change it back.
export const isUnsorted = (recording: Placed): boolean =>
  !recording.project_id && [...UNSORTED, "manual"].includes(recording.project_status ?? "");

// projectIds: the projects the user is a member of (they still decide which
// clients the user has). clientIds: every client id with the name of one of
// those clients, in any project. Recordings are shown by client, so a client
// that is in several projects shows all of its recordings.
export type Scope = { all: true } | { all: false; projectIds: string[]; clientIds: string[] };

export async function scopeOf(user: User): Promise<Scope> {
  if (isAdmin(user)) return { all: true };
  const { data, error } = await supabase.from("project_members").select("project_id").eq("user_id", user.id);
  // Failing here must never fall back to "show everything".
  if (error) throw new Error(`Loading project access failed: ${error.message}`);
  const projectIds = (data ?? []).map((row) => row.project_id as string);
  if (projectIds.length === 0) return { all: false, projectIds, clientIds: [] };

  const clients = await supabase.from("project_clients").select("id,project_id,name");
  if (clients.error) throw new Error(`Loading client access failed: ${clients.error.message}`);
  const nameOf = (name: string) => name.trim().toLowerCase();
  const mine = new Set(clients.data.filter((c) => projectIds.includes(c.project_id)).map((c) => nameOf(c.name)));
  const clientIds = clients.data.filter((c) => mine.has(nameOf(c.name))).map((c) => c.id as string);
  return { all: false, projectIds, clientIds };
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

// Client ids for a query's .overlaps("client_ids", ...), same empty-list rule.
export const visibleClients = (scope: { clientIds: string[] }): string[] =>
  scope.clientIds.length > 0 ? scope.clientIds : [NO_PROJECT];

// A recording is visible when one of the clients found in it is the user's.
export const canSeeRecording = (scope: Scope, recording: Placed): boolean =>
  scope.all || (recording.client_ids ?? []).some((id) => scope.clientIds.includes(id));

// One recording: has a client of the user, or unsorted and the user is a manager.
export const canOpen = (user: User, scope: Scope, recording: Placed): boolean =>
  canSeeRecording(scope, recording) || (isManager(user) && isUnsorted(recording));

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
    supabase.from("recordings").select("project_id,project_status,client_ids").eq("recording_id", recordingId).maybeSingle(),
  ]);
  if (error) throw new Error(`Loading recording failed: ${error.message}`);
  const ok = data !== null && canOpen(user, scope, data);
  if (ok) {
    if (allowed.size > 5000) allowed.clear(); // keep memory bounded
    allowed.set(key, Date.now() + ALLOWED_FOR_MS);
  }
  return ok;
}
