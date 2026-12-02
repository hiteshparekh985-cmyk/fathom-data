import { supabase } from "../lib/supabase.js";

const TABLE = "activity_log";
export const ACTIVITY_PAGE_SIZE = 50;
// Postgres / PostgREST codes for "that table does not exist": the
// activity_log migration has not been run yet.
const MISSING_TABLE_CODES = ["42P01", "PGRST205"];

// Who did it: the logged-in user, or null for the app itself (automatic sync).
export type Actor = { id: string; email?: string | null } | null;
export type Target = { type: string; id?: string | number | null; label?: string | null };

// Records one action. Never waits and never throws: if the log can not be
// written, the user's action still succeeds and the reason goes to the console.
export function logActivity(actor: Actor, action: string, target?: Target, details: Record<string, unknown> = {}): void {
  const row = {
    actor_id: actor?.id ?? null,
    actor_email: actor?.email?.toLowerCase() ?? null,
    action,
    target_type: target?.type ?? null,
    target_id: target?.id == null ? null : String(target.id),
    target_label: target?.label?.slice(0, 200) ?? null,
    details,
  };
  void Promise.resolve(supabase.from(TABLE).insert(row)).then(
    ({ error }) => {
      if (error && !MISSING_TABLE_CODES.includes(error.code)) console.error(`Saving activity "${action}" failed:`, error.message);
    },
    (err: unknown) => console.error(`Saving activity "${action}" failed:`, err),
  );
}

export type ActivityFilters = {
  page: number;
  actor?: string;
  // An area like "project", or one action like "project.deleted".
  action?: string;
  from?: string;
  to?: string;
};

export class MissingActivityTableError extends Error {}

// Newest first, one page at a time.
export async function listActivity(filters: ActivityFilters) {
  let query = supabase
    .from(TABLE)
    .select("id,at,actor_email,action,target_type,target_id,target_label,details", { count: "exact" });
  if (filters.actor === "system") {
    // Failed logins and used invites have no user either, but a person did them.
    query = query.is("actor_email", null).not("action", "in", '("auth.login_failed","invite.used")');
  } else if (filters.actor) query = query.eq("actor_email", filters.actor.toLowerCase());
  if (filters.action) query = filters.action.includes(".") ? query.eq("action", filters.action) : query.like("action", `${filters.action}.%`);
  if (filters.from) query = query.gte("at", filters.from);
  if (filters.to) query = query.lt("at", filters.to);

  const start = (filters.page - 1) * ACTIVITY_PAGE_SIZE;
  const { data, count, error } = await query
    .order("at", { ascending: false })
    .order("id", { ascending: false })
    .range(start, start + ACTIVITY_PAGE_SIZE - 1);
  if (error) {
    if (MISSING_TABLE_CODES.includes(error.code)) throw new MissingActivityTableError();
    throw new Error(`Listing activity failed: ${error.message}`);
  }
  return { items: data ?? [], total: count ?? 0, page: filters.page, pageSize: ACTIVITY_PAGE_SIZE };
}

// The people who appear in the recent log, for the "User" filter.
export async function activityActors(): Promise<string[]> {
  const { data, error } = await supabase
    .from(TABLE)
    .select("actor_email")
    .not("actor_email", "is", null)
    .order("at", { ascending: false })
    .limit(2000);
  if (error) return [];
  return [...new Set((data ?? []).map((row) => row.actor_email as string))].sort();
}
