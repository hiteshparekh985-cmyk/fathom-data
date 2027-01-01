import { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { isAdmin, isManager, requireAdmin, requireAllowedEmail, requireAuth, requireProjectEditor } from "../middleware/auth.js";
import { canOpen, canSee, isUnsorted, mayOpenRecording, scopeOf, UNSORTED, visibleClients, type Scope } from "../services/access.js";
import { memberCandidates } from "../services/members.js";
import { supabase } from "../lib/supabase.js";
import { isConfigured, loadConnections, toPublic } from "../services/connections.js";
import { arrivalsSince, getSyncState, prioritize, startSync } from "../services/sync.js";
import { ownNames, withDisplayTitle } from "../services/titles.js";
import { connections } from "./connections.js";
import { media } from "./media.js";
import { hasThumbnail } from "../services/thumbnails.js";
import { validateBody } from "../middleware/validate.js";
import { loadProjects, MissingSchemaError, setRecordingProject } from "../services/projects.js";
import { projects } from "./projects.js";
import { users } from "./users.js";
import { activityActors, listActivity, logActivity, MissingActivityTableError } from "../services/activity.js";

// Every route added to this router requires a logged-in user.
export const api = Router();
api.use(requireAuth);

// A playing video asks for a chunk every few seconds, far more often than
// anyone clicks. It gets its own, larger allowance so that watching a
// recording cannot lock the viewer out of the rest of the app.
export const isMediaPath = (path: string) => /^\/(api\/)?recordings\/\d+\/media\//.test(path);

// Each user gets their own allowance, so one person cannot use up everyone's.
api.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 600,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (_req, res) => String(res.locals.user.id),
    message: { error: "Too many requests" },
    skip: (req) => isMediaPath(req.path),
  }),
);
const mediaLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 6000,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (_req, res) => String(res.locals.user.id),
  message: { error: "Too many requests" },
});

api.get("/me", (_req, res) => {
  const { id, email } = res.locals.user;
  res.json({ id, email, admin: isAdmin(res.locals.user) });
});

// The frontend reports logins, logouts, signups and password changes here,
// with the user's own token, so they are logged for not-yet-allowed users too.
// Anyone can sign up, so each user can only add a few of these rows.
const authEvent = z.object({ action: z.enum(["login", "logout", "signup", "password_changed"]) });
const authEventLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (_req, res) => String(res.locals.user.id),
  message: { error: "Too many requests" },
});
api.post("/activity/auth", authEventLimit, validateBody(authEvent), (req, res) => {
  const { id, email } = res.locals.user;
  // Only password changes are kept: sign-ins and sign-outs are too frequent
  // to be worth the space (failed logins are logged elsewhere).
  if (req.body.action === "password_changed") logActivity({ id, email }, "auth.password_changed");
  res.status(204).end();
});

// Everything below also requires the user's email to be in ALLOWED_EMAILS.
api.use(requireAllowedEmail);

// The video and cover image of a recording follow the same rule as the
// recording itself. 404, not 403, so nobody can tell which ids exist.
const recordingAccess: RequestHandler = async (req, res, next) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.id);
  if (!id.success || !(await mayOpenRecording(res.locals.user, id.data))) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  next();
};

// Fathom accounts affect every client's data: admins only. (Invite links
// still work: they use routes/public.ts, not these.)
api.use("/connections", requireAdmin, connections);
api.use("/projects", projects);
api.use("/admin/users", requireAdmin, users);
api.use("/recordings/:id/media", mediaLimit, recordingAccess, media);

const PAGE_SIZE = 24;
const LIST_COLUMNS = [
  "recording_id",
  "title",
  "meeting_title",
  "url",
  "share_url",
  "recording_start_time",
  "recording_end_time",
  "recorded_by_name",
  "recorded_by_email",
  "calendar_invitees",
  "speakers",
  "has_transcript",
  "has_summary",
  "content_synced_at",
  "project_id",
  "project_status",
  "client_ids",
].join(",");

// Postgres / PostgREST codes for "that column or table does not exist":
// supabase/connections.sql has not been run yet.
const MISSING_SCHEMA_CODES = ["42703", "42P01", "PGRST204", "PGRST205"];

const emptyOr = <T extends z.ZodType>(schema: T) => z.union([z.literal(""), schema]).default("");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const listQuery = z.object({
  q: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  // Connection id: show only that Fathom account's recordings. Empty = all accounts.
  account: emptyOr(z.uuid()),
  // Recording date range, as calendar days in the visitor's timezone.
  from: emptyOr(day),
  to: emptyOr(day),
  // Visitor's offset from UTC in minutes (India = 330), so "a day" means their day.
  tz: z.coerce.number().int().min(-840).max(840).default(0),
  // complete: transcript and summary are here. pending: not fetched yet.
  // incomplete: fetched, but Fathom had no transcript or no summary.
  status: emptyOr(z.enum(["complete", "pending", "incomplete"])),
  sort: z.enum(["newest", "oldest", "title"]).default("newest"),
  // Project id, or the recordings without one: "unassigned" (nothing matched)
  // and "review" (two projects matched equally).
  project: emptyOr(z.union([z.uuid(), z.enum(["unassigned", "review", "none"])])),
  // Client ids, comma separated (one name can exist in several projects):
  // recordings where any of them was found.
  client: z
    .string()
    .default("")
    .transform((value) => (value === "" ? [] : value.split(",")))
    .pipe(z.array(z.uuid()).max(50)),
});

// Start of a calendar day in the visitor's timezone, as a UTC instant.
function dayStart(value: string, tzMinutes: number, addDays = 0): string {
  const [year, month, date] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + addDays) - tzMinutes * 60000).toISOString();
}

const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");
// A value inside an .or() filter, in double quotes, so commas, dots or
// brackets typed in a search cannot break the filter.
const quoteFilter = (text: string) => `"${text.replace(/["\\]/g, "\\$&")}"`;

api.get("/recordings", async (req, res) => {
  const parsed = listQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request" });
    return;
  }
  const { q, page, account, from, to, tz, status, sort, project, client } = parsed.data;
  const scope = await scopeOf(res.locals.user);

  // The same accounts as the Fathom accounts page: connected ones only.
  const { data: accounts, error: accountsError } = await loadConnections().then(
    (data) => ({ data: data.filter(isConfigured), error: null }),
    (error: Error) => ({ data: null, error }),
  );
  if (!accounts) {
    if (/does not exist|schema cache/i.test(accountsError.message)) {
      res.status(503).json({ error: "migration_required" });
      return;
    }
    throw accountsError;
  }

  // The projects with their clients, for the Project and Client drop-downs.
  const projectList = await loadProjects().catch((err: unknown) => {
    if (err instanceof MissingSchemaError) return null;
    throw err;
  });
  if (!projectList) {
    res.status(503).json({ error: "migration_required" });
    return;
  }

  const selected = account ? accounts.find((c) => c.id === account) : undefined;
  if (account && !selected) {
    res.status(400).json({ error: "Invalid request" });
    return;
  }

  // All filtering, sorting and paging happens in the database.
  let query = supabase.from("recordings").select(LIST_COLUMNS, { count: "exact" });
  // Applied first and always: every other filter, the search and the total
  // count then only ever see recordings this user may see.
  // Managers may also list the unsorted ones, to help sort them.
  const sorting = isManager(res.locals.user) && (UNSORTED.includes(project) || project === "none");
  if (!scope.all && !sorting) query = query.overlaps("client_ids", visibleClients(scope));

  if (selected) {
    // An account's recordings are the ones it recorded (Fathom's recorded_by).
    // Before its email is known, fall back to the ones it synced.
    query = selected.fathom_user_email
      ? query.ilike("recorded_by_email", escapeLike(selected.fathom_user_email))
      : query.eq("connection_id", selected.id);
  }
  if (q) {
    // The search matches what a card shows: the title, the people on the call
    // (speakers, shown instead of placeholder titles), and the recordings of
    // clients whose name or other spelling matches.
    const like = quoteFilter(`%${escapeLike(q)}%`);
    const needle = q.toLowerCase();
    const clientIds = projectList
      .flatMap((p) => p.clients)
      .filter((c) => [c.name, ...c.aliases].some((name) => name.toLowerCase().includes(needle)))
      .map((c) => c.id);
    const terms = [`title.ilike.${like}`, `speakers_text.ilike.${like}`];
    if (clientIds.length > 0) terms.push(`client_ids.ov.{${clientIds.join(",")}}`);
    query = query.or(terms.join(","));
  }
  if (from) query = query.gte("recording_start_time", dayStart(from, tz));
  if (to) query = query.lt("recording_start_time", dayStart(to, tz, 1));

  // "none": marked by hand as having no client.
  if (project === "none") query = query.eq("project_status", "manual").is("project_id", null);
  else if (project === "unassigned" || project === "review") query = query.eq("project_status", project).or(NO_CLIENTS);
  else if (project) query = query.eq("project_id", project);
  if (client.length > 0) query = query.overlaps("client_ids", client);

  if (status === "complete") query = query.eq("has_transcript", true).eq("has_summary", true);
  if (status === "pending") query = query.is("content_synced_at", null);
  if (status === "incomplete") {
    query = query.not("content_synced_at", "is", null).or("has_transcript.eq.false,has_summary.eq.false");
  }

  // "Title" sorts by the name on the card, which is worked out here, so every
  // match is read and then one page is cut out.
  const byTitle = sort === "title";
  const start = (page - 1) * PAGE_SIZE;
  // A stable second key keeps pages from overlapping when two rows tie.
  query = query
    .order("recording_start_time", { ascending: sort === "oldest", nullsFirst: false })
    .order("recording_id", { ascending: false });

  type ListRow = {
    recording_id: number;
    title: string | null;
    meeting_title: string | null;
    recorded_by_name: string | null;
    speakers: unknown;
  };
  const rows: ListRow[] = [];
  let total = 0;
  for (;;) {
    const from = byTitle ? rows.length : start;
    const { data, count, error } = await query.range(from, from + (byTitle ? 1000 : PAGE_SIZE) - 1);
    if (error) {
      if (MISSING_SCHEMA_CODES.includes(error.code)) {
        res.status(503).json({ error: "migration_required" });
        return;
      }
      throw new Error(`Listing recordings failed: ${error.message}`);
    }
    rows.push(...(data as unknown as ListRow[]));
    total = count ?? 0;
    if (!byTitle || data.length === 0 || rows.length >= total) break;
  }

  const own = ownNames(accounts);
  let items = rows.map((row) => withDisplayTitle(row, own));
  if (byTitle) {
    const shown = (row: (typeof items)[number]) => row.display_title || row.title || row.meeting_title || "";
    items = items.sort((a, b) => shown(a).localeCompare(shown(b))).slice(start, start + PAGE_SIZE);
  }
  res.json({
    // has_thumbnail: a cover image is stored, so the card can show it straight away.
    items: items.map((row) => ({ ...row, has_thumbnail: hasThumbnail(row.recording_id) })),
    total,
    page,
    pageSize: PAGE_SIZE,
    accounts: accounts.map(toPublic),
    // Project and client names are confidential too: only the user's own.
    projects: projectList.filter((p) => canSee(scope, p.id)),
  });
});

const MAX_ANNOUNCED_TITLES = 5;

// New recordings since `since` (a time this endpoint returned earlier as
// `now`), grouped by the Fathom account they came from. Open pages ask this
// every few seconds to announce new meetings. Without `since` it only tells
// the time, which becomes the caller's starting point.
api.get("/recordings/new", async (req, res) => {
  const since = z.coerce.number().int().min(0).safeParse(req.query.since);
  const now = Date.now();
  let fresh = since.success ? arrivalsSince(since.data) : [];

  // Announce only recordings this user may open. A brand-new recording has
  // no project until matching runs (a few seconds after sync), so
  // non-admins hear about it on a later poll, once it is matched.
  const scope = await scopeOf(res.locals.user);
  if (!scope.all && fresh.length > 0) {
    const { data, error } = await supabase
      .from("recordings")
      .select("recording_id")
      .in("recording_id", fresh.map((arrival) => arrival.recordingId))
      .overlaps("client_ids", visibleClients(scope));
    if (error) throw new Error(`Checking new recordings failed: ${error.message}`);
    const mine = new Set((data ?? []).map((row) => row.recording_id));
    fresh = fresh.filter((arrival) => mine.has(arrival.recordingId));
  }

  if (fresh.length === 0) {
    res.json({ now, total: 0, groups: [] });
    return;
  }

  const accounts = await loadConnections();
  const own = ownNames(accounts);
  // Titles of the newest few per account; the rest are only counted.
  const wanted = accounts.flatMap((account) =>
    fresh.filter((arrival) => arrival.connectionId === account.id).slice(-MAX_ANNOUNCED_TITLES).map((arrival) => arrival.recordingId),
  );
  const { data, error } = await supabase
    .from("recordings")
    .select("recording_id,title,recorded_by_name,speakers,recording_start_time")
    .in("recording_id", wanted)
    .order("recording_start_time", { ascending: false, nullsFirst: false });
  if (error) throw new Error(`Loading new recordings failed: ${error.message}`);
  const rows = (data ?? []).map((row) => withDisplayTitle(row, own));

  const groups = accounts
    .map((account) => {
      const mine = fresh.filter((arrival) => arrival.connectionId === account.id);
      const ids = new Set(mine.map((arrival) => arrival.recordingId));
      return {
        account: { id: account.id, email: account.fathom_user_email, name: account.fathom_user_name, label: account.label },
        count: mine.length,
        items: rows
          .filter((row) => ids.has(row.recording_id))
          .map((row) => ({ recording_id: row.recording_id, title: row.display_title ?? row.title })),
      };
    })
    .filter((group) => group.count > 0);

  res.json({ now, total: groups.reduce((sum, group) => sum + group.count, 0), groups });
});

// A recording with a client found is mapped (access follows the client), even
// when two projects tied. Only the ones with no client at all need sorting.
const NO_CLIENTS = "client_ids.is.null,client_ids.eq.{}";

// The bell of admins and managers: recent recordings no client was found in.
const UNSORTED_DAYS = 7;
const UNSORTED_SHOWN = 20;
api.get("/recordings/unsorted", requireProjectEditor, async (_req, res) => {
  const since = new Date(Date.now() - UNSORTED_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data, count, error } = await supabase
    .from("recordings")
    .select("recording_id,title,recorded_by_name,speakers,recording_start_time", { count: "exact" })
    .in("project_status", UNSORTED)
    .or(NO_CLIENTS)
    .gte("recording_start_time", since)
    .order("recording_start_time", { ascending: false })
    .limit(UNSORTED_SHOWN);
  if (error) throw new Error(`Loading unsorted recordings failed: ${error.message}`);
  const [scope, projectList, accounts] = await Promise.all([scopeOf(res.locals.user), loadProjects(), loadConnections()]);
  const own = ownNames(accounts);
  res.json({
    total: count ?? 0,
    items: (data ?? []).map((row) => {
      const { recording_id, title, display_title, recording_start_time } = withDisplayTitle(row, own);
      return { recording_id, title: display_title ?? title, recording_start_time };
    }),
    // A manager can sort only into their own projects (other names are confidential).
    projects: projectList.filter((p) => canSee(scope, p.id)).map(({ id, name, clients }) => ({
      id,
      name,
      clients: clients.map((client) => ({ id: client.id, name: client.name })),
    })),
  });
});

// Every recording with no client, counted for the sidebar.
api.get("/recordings/unmapped-count", requireProjectEditor, async (_req, res) => {
  const { count, error } = await supabase
    .from("recordings")
    .select("recording_id", { count: "exact", head: true })
    .eq("project_status", "unassigned")
    .or(NO_CLIENTS);
  if (error) throw new Error(`Counting unmapped recordings failed: ${error.message}`);
  res.json({ total: count ?? 0 });
});

api.get("/recordings/:id", async (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.id);
  if (!id.success) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const { data, error } = await supabase
    .from("recordings")
    .select("*")
    .eq("recording_id", id.data)
    .maybeSingle();
  if (error) throw new Error(`Loading recording failed: ${error.message}`);
  const scope = await scopeOf(res.locals.user);
  // Someone else's recording answers exactly like a missing one, so guessing
  // ids reveals nothing.
  if (!data || !canOpen(res.locals.user, scope, data)) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  // Someone is looking at a recording whose transcript and summary have not
  // been fetched yet: fetch this one before the rest of the queue.
  if (data.content_synced_at === null && data.connection_id) prioritize(data.recording_id);
  const own = ownNames(await loadConnections());
  res.json({ ...withDisplayTitle(data, own), neighbors: await neighbors(data.recording_start_time, own, scope) });
});

// Chooses a recording's project by hand. project_id null hands it back to
// automatic matching. Moving a recording into a project shows it to that
// project's members, so admins may move any; managers may only put an
// unsorted one into one of their own projects.
const projectChoice = z.object({
  project_id: z.uuid().nullable(),
  client_id: z.uuid().nullable().optional(),
  no_client: z.boolean().optional(),
});

// A manager's own recent mappings, so that Undo works. Kept in memory: after a
// restart, only an admin can change them.
const UNDO_MS = 2 * 60 * 1000;
const mappedBy = new Map<number, { userId: string; until: number }>();

api.put("/recordings/:id/project", requireProjectEditor, validateBody(projectChoice), async (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.id);
  if (id.success && !isAdmin(res.locals.user)) {
    const scope = await scopeOf(res.locals.user);
    const { data, error } = await supabase
      .from("recordings")
      .select("project_id,project_status")
      .eq("recording_id", id.data)
      .maybeSingle();
    if (error) throw new Error(`Loading recording failed: ${error.message}`);
    // Without a project (automatic, or no client) any unsorted call may be changed.
    const allowed = req.body.project_id ? canSee(scope, req.body.project_id) : true;
    const mine = mappedBy.get(id.data);
    // Undo only: it takes the project away again, never gives another one.
    const undoing = !req.body.project_id && mine !== undefined && mine.userId === res.locals.user.id && mine.until > Date.now();
    if (!data || (!undoing && (!isUnsorted(data) || !allowed))) {
      res.status(403).json({ error: "admin_only" });
      return;
    }
  }
  const outcome = id.success
    ? await setRecordingProject(id.data, req.body.project_id, req.body.client_id ?? null, req.body.no_client ?? false)
    : "no_recording";
  if (outcome === "no_recording") res.status(404).json({ error: "Not found" });
  else if (outcome === "no_project" || outcome === "no_client") res.status(400).json({ error: "Invalid request" });
  else {
    // Any later change ends the earlier Undo, so a manager cannot undo an admin's choice.
    mappedBy.delete(id.data!);
    if (!isAdmin(res.locals.user) && req.body.project_id) {
      mappedBy.set(id.data!, { userId: res.locals.user.id, until: Date.now() + UNDO_MS });
    }
    res.status(204).end();
  }
});

type Neighbor ={ recording_id: number; title: string | null; display_title: string | null } | null;

// The recordings just after and just before this one in time, for the
// "newer" and "older" buttons. Only among the ones this user may see, or the
// buttons would leak other clients' titles.
async function neighbors(startTime: string | null, own: string[], scope: Scope): Promise<{ newer: Neighbor; older: Neighbor }> {
  if (!startTime) return { newer: null, older: null };
  const next = async (newer: boolean): Promise<Neighbor> => {
    let base = supabase.from("recordings").select("recording_id,title,recorded_by_name,speakers");
    if (!scope.all) base = base.overlaps("client_ids", visibleClients(scope));
    const { data, error } = await (newer ? base.gt("recording_start_time", startTime) : base.lt("recording_start_time", startTime))
      .order("recording_start_time", { ascending: newer })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(`Loading neighbouring recording failed: ${error.message}`);
    if (!data) return null;
    const { recording_id, title, display_title } = withDisplayTitle(data, own);
    return { recording_id, title, display_title };
  };
  const [newer, older] = await Promise.all([next(true), next(false)]);
  return { newer, older };
}

api.get("/sync", (_req, res) => {
  res.json(getSyncState());
});

// People an admin can add to projects (the Members dialog). Admins only:
// it lists every signed-up user's email.
api.get("/users", requireAdmin, async (_req, res) => {
  res.json({ items: await memberCandidates() });
});

// Starting a sync pulls every account's recordings: admins only.
api.post("/sync", requireAdmin, (_req, res) => {
  logActivity(res.locals.user, "sync.started");
  res.status(202).json(startSync());
});

const optional = <T extends z.ZodType>(schema: T) => z.union([z.literal("").transform(() => undefined), schema]).optional();
const activityQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  // An email, or "system" for what the app did by itself.
  actor: optional(z.union([z.literal("system"), z.email()])),
  // An area like "project", or one action like "project.deleted".
  action: optional(z.string().regex(/^[a-z_]+(\.[a-z_]+)?$/)),
  from: optional(z.iso.datetime()),
  to: optional(z.iso.datetime()),
});

// The activity log, newest first. Admins only: it names recordings, projects
// and clients of every customer. Admins see all of it.
api.get("/activity", requireAdmin, async (req, res) => {
  const parsed = activityQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request" });
    return;
  }
  try {
    const [list, actors] = await Promise.all([listActivity(parsed.data), activityActors()]);
    // The text of a server error can hold database details: it stays in the
    // table, and the page only gets where the error happened.
    const items = list.items.map((row) =>
      row.action === "server.error" ? { ...row, details: { method: row.details?.method, path: row.details?.path } } : row,
    );
    res.json({ ...list, items, actors });
  } catch (err) {
    if (err instanceof MissingActivityTableError) {
      res.status(503).json({ error: "migration_required" });
      return;
    }
    throw err;
  }
});
