import { supabase } from "../lib/supabase.js";
import { isAdmin } from "../middleware/auth.js";

// Project members: which non-admin users may see a project's recordings
// (the rule itself is in services/access.ts). Only admins manage this.

export type Candidate = { id: string; email: string };

// People an admin can add to a project: users who signed up and confirmed
// their email. Admins are left out because they already see everything.
// Adding someone to a project also lets them into the app (requireAllowedEmail).
export async function memberCandidates(): Promise<Candidate[]> {
  const PER_PAGE = 1000; // the most Supabase returns at once
  const people: Candidate[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: PER_PAGE });
    if (error) throw new Error(`Listing users failed: ${error.message}`);
    for (const user of data.users) {
      if (!user.email || !user.email_confirmed_at || isAdmin(user)) continue;
      people.push({ id: user.id, email: user.email.toLowerCase() });
    }
    if (data.users.length < PER_PAGE) break;
  }
  return people.sort((a, b) => a.email.localeCompare(b.email));
}

// project id -> its members' user ids.
export async function loadMembers(): Promise<Map<string, string[]>> {
  const { data, error } = await supabase.from("project_members").select("project_id,user_id");
  if (error) throw new Error(`Loading project members failed: ${error.message}`);
  const members = new Map<string, string[]>();
  for (const row of data) members.set(row.project_id, [...(members.get(row.project_id) ?? []), row.user_id]);
  return members;
}

export class UnknownUserError extends Error {}

// Makes `userIds` the project's members. Ids that are not a current
// candidate (unknown, unconfirmed or admin) are refused, so a crafted
// request cannot attach arbitrary accounts. Returns the emails added and
// removed, for the activity log; null when there is no such project.
export async function setMembers(
  projectId: string,
  userIds: string[],
  addedBy: string,
): Promise<{ added: string[]; removed: string[] } | null> {
  const project = await supabase.from("projects").select("id").eq("id", projectId).maybeSingle();
  if (project.error) throw new Error(`Loading project failed: ${project.error.message}`);
  if (!project.data) return null;

  const candidates = await memberCandidates();
  const emailOf = new Map(candidates.map((person) => [person.id, person.email]));
  const wanted = [...new Set(userIds)];
  if (wanted.some((id) => !emailOf.has(id))) throw new UnknownUserError();

  const current = await supabase.from("project_members").select("user_id").eq("project_id", projectId);
  if (current.error) throw new Error(`Loading project members failed: ${current.error.message}`);
  const before = current.data.map((row) => row.user_id as string);

  const toAdd = wanted.filter((id) => !before.includes(id));
  const toRemove = before.filter((id) => !wanted.includes(id));
  if (toRemove.length > 0) {
    const { error } = await supabase.from("project_members").delete().eq("project_id", projectId).in("user_id", toRemove);
    if (error) throw new Error(`Removing project members failed: ${error.message}`);
  }
  if (toAdd.length > 0) {
    const { error } = await supabase
      .from("project_members")
      .insert(toAdd.map((user_id) => ({ project_id: projectId, user_id, added_by: addedBy })));
    if (error) throw new Error(`Adding project members failed: ${error.message}`);
  }
  // Someone removed may no longer be a candidate (e.g. made admin): fall back to the id.
  return { added: toAdd.map((id) => emailOf.get(id) ?? id), removed: toRemove.map((id) => emailOf.get(id) ?? id) };
}
