import { supabase } from "../lib/supabase.js";
import { createProject, DuplicateNameError, MissingSchemaError, updateProject, type ClientInput } from "./projects.js";

// Project changes requested by managers (table project_changes).
//
// Client names decide which recordings belong to which project, so a
// manager's edit could pull other clients' recordings into their project, or
// take recordings away from another team. That is why a manager's new
// project or edit is only stored here as a request; it is applied, and the
// recordings matched again, only when an admin approves it.

export type ChangeRequest = {
  id: string;
  project_id: string | null; // null = a new project
  name: string;
  clients: ClientInput[];
  requested_by: string | null;
  requested_by_email: string | null;
  requested_at: string;
  status: "pending" | "approved" | "rejected";
  decided_at: string | null;
};

const COLUMNS = "id,project_id,name,clients,requested_by,requested_at,status,decided_at";
const MISSING_SCHEMA_CODES = ["42703", "42P01", "PGRST204", "PGRST205"];
const UNIQUE_VIOLATION = "23505";

function fail(what: string, error: { code?: string; message: string }): never {
  if (error.code && MISSING_SCHEMA_CODES.includes(error.code)) throw new MissingSchemaError(what);
  throw new Error(`${what} failed: ${error.message}`);
}

// Stores a manager's request. For an existing project it replaces any request
// still waiting for that project, so the admin only ever reviews the latest.
// The caller has already checked that the manager may see the project.
export async function requestChange(userId: string, projectId: string | null, name: string, clients: ClientInput[]): Promise<string> {
  if (projectId === null) {
    // Refuse a name that is already taken now, instead of only at approval.
    // (This tells a manager that the name exists, and nothing else.)
    const { data, error } = await supabase.from("projects").select("id").ilike("name", name.trim().replace(/[\\%_]/g, "\\$&"));
    if (error) fail("Checking the project name", error);
    if (data.length > 0) throw new DuplicateNameError(name);
  } else {
    const { error } = await supabase.from("project_changes").delete().eq("project_id", projectId).eq("status", "pending");
    if (error) fail("Replacing the earlier request", error);
  }
  const { data, error } = await supabase
    .from("project_changes")
    .insert({ project_id: projectId, name: name.trim(), clients, requested_by: userId })
    .select("id")
    .single();
  // Two requests for the same project at the same moment: the other one won.
  if (error?.code === UNIQUE_VIOLATION) throw new Error("Another request for this project was just saved; try again.");
  if (error) fail("Saving the request", error);
  return data.id as string;
}

// Requests waiting for an admin, oldest first, with the requester's email.
export async function pendingChanges(): Promise<ChangeRequest[]> {
  const { data, error } = await supabase.from("project_changes").select(COLUMNS).eq("status", "pending").order("requested_at");
  if (error) fail("Loading requests", error);
  return withEmails(data as Omit<ChangeRequest, "requested_by_email">[]);
}

// A manager's own requests: the waiting ones, and those decided in the last
// 14 days so they can see an approval or rejection.
export async function myChanges(userId: string): Promise<ChangeRequest[]> {
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from("project_changes")
    .select(COLUMNS)
    .eq("requested_by", userId)
    .or(`status.eq.pending,decided_at.gte.${since}`)
    .order("requested_at", { ascending: false })
    .limit(100);
  if (error) fail("Loading requests", error);
  return (data as Omit<ChangeRequest, "requested_by_email">[]).map((row) => ({ ...row, requested_by_email: null }));
}

export class RequestGoneError extends Error {}

// Applies a waiting request. The request is marked approved first, so a
// double click or two admins at once can apply it only once; if applying
// fails it goes back to waiting. Returns the request and the project id.
export async function approveChange(id: string, adminId: string): Promise<{ request: ChangeRequest; projectId: string }> {
  const request = await claim(id, adminId, "approved");
  try {
    let projectId = request.project_id;
    if (projectId === null) {
      projectId = await createProject(request.name, request.clients);
      // The manager who asked for the project can see and edit it.
      if (request.requested_by) {
        const { error } = await supabase
          .from("project_members")
          .insert({ project_id: projectId, user_id: request.requested_by, added_by: adminId });
        if (error) fail("Adding the manager to the new project", error);
      }
    } else if (!(await updateProject(projectId, request.name, request.clients))) {
      throw new RequestGoneError(); // the project was deleted meanwhile
    }
    return { request, projectId };
  } catch (err) {
    await supabase.from("project_changes").update({ status: "pending", decided_by: null, decided_at: null }).eq("id", id);
    throw err;
  }
}

export async function rejectChange(id: string, adminId: string): Promise<ChangeRequest> {
  return claim(id, adminId, "rejected");
}

// Marks a waiting request as decided; RequestGoneError when it is no longer waiting.
async function claim(id: string, adminId: string, status: "approved" | "rejected"): Promise<ChangeRequest> {
  const { data, error } = await supabase
    .from("project_changes")
    .update({ status, decided_by: adminId, decided_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending")
    .select(COLUMNS);
  if (error) fail("Deciding the request", error);
  if (data.length === 0) throw new RequestGoneError();
  const [row] = await withEmails(data as Omit<ChangeRequest, "requested_by_email">[]);
  return row;
}

// Adds each requester's email (for the admin's list and the activity log).
async function withEmails(rows: Omit<ChangeRequest, "requested_by_email">[]): Promise<ChangeRequest[]> {
  const ids = [...new Set(rows.map((row) => row.requested_by).filter((id): id is string => Boolean(id)))];
  const emails = new Map<string, string | null>();
  await Promise.all(
    ids.map(async (userId) => {
      const { data } = await supabase.auth.admin.getUserById(userId);
      emails.set(userId, data.user?.email ?? null);
    }),
  );
  return rows.map((row) => ({ ...row, requested_by_email: row.requested_by ? (emails.get(row.requested_by) ?? null) : null }));
}
