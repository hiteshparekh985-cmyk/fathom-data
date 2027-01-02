import { supabase } from "../lib/supabase.js";

// Projects (e.g. "C-Chandler-Oscar") and their clients (Oscar, Varsha), and
// the matching that decides which project each recording belongs to.
//
// Matching uses names only:
//  - strong: a client's name is a speaker, or an invited guest's name or email
//  - weak:   the name is only said in the transcript, at least MIN_MENTIONS times
// One project per recording. Strong beats weak; a tie means "review" (someone
// chooses); nothing found means "unassigned". A project chosen by hand
// ("manual") is never changed by matching.

export type Client = { id: string; project_id: string; name: string; aliases: string[] };
export type Project = { id: string; name: string; clients: Client[] };
export type ClientInput = { name: string; aliases: string[] };
export type ProjectStatus = "auto" | "unsure" | "review" | "manual" | "unassigned";

export class DuplicateNameError extends Error {}
// supabase/projects.sql has not been run yet.
export class MissingSchemaError extends Error {}

const UNIQUE_VIOLATION = "23505";
const MISSING_SCHEMA_CODES = ["42703", "42P01", "PGRST204", "PGRST205"];

function fail(what: string, error: { code?: string; message: string }): never {
  if (error.code && MISSING_SCHEMA_CODES.includes(error.code)) throw new MissingSchemaError(what);
  throw new Error(`${what} failed: ${error.message}`);
}

const key = (name: string) => name.trim().toLowerCase();

// --- Projects and clients -----------------------------------------------------

export async function loadProjects(): Promise<Project[]> {
  const [projects, clients] = await Promise.all([
    supabase.from("projects").select("id,name").order("name"),
    supabase.from("project_clients").select("id,project_id,name,aliases").order("name"),
  ]);
  if (projects.error) fail("Loading projects", projects.error);
  if (clients.error) fail("Loading clients", clients.error);
  return projects.data.map((project) => ({
    ...project,
    clients: clients.data.filter((client) => client.project_id === project.id),
  }));
}

// How many recordings belong to each project (project id -> count).
export async function recordingCounts(): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const PAGE_ROWS = 1000; // the most rows Supabase returns at once
  for (let from = 0; ; from += PAGE_ROWS) {
    const { data, error } = await supabase
      .from("recordings")
      .select("project_id")
      .not("project_id", "is", null)
      .order("recording_id")
      .range(from, from + PAGE_ROWS - 1);
    if (error) fail("Counting recordings per project", error);
    for (const row of data) counts.set(row.project_id, (counts.get(row.project_id) ?? 0) + 1);
    if (data.length < PAGE_ROWS) return counts;
  }
}

export async function createProject(name: string, clients: ClientInput[]): Promise<string> {
  const { data, error } = await supabase.from("projects").insert({ name: name.trim() }).select("id").single();
  if (error) {
    if (error.code === UNIQUE_VIOLATION) throw new DuplicateNameError(name);
    fail("Creating project", error);
  }
  await replaceClients(data.id, clients);
  return data.id as string;
}

// false when there is no such project.
export async function updateProject(id: string, name: string, clients: ClientInput[]): Promise<boolean> {
  const { data, error } = await supabase.from("projects").update({ name: name.trim() }).eq("id", id).select("id");
  if (error) {
    if (error.code === UNIQUE_VIOLATION) throw new DuplicateNameError(name);
    fail("Saving project", error);
  }
  if (data.length === 0) return false;
  await replaceClients(id, clients);
  return true;
}

// Its recordings, including ones assigned by hand, go back to automatic matching.
// false when there is no such project.
export async function deleteProject(id: string): Promise<boolean> {
  const released = await supabase
    .from("recordings")
    .update({ project_id: null, project_status: "unassigned", client_ids: [], project_matched_at: null })
    .eq("project_id", id);
  if (released.error) fail("Releasing recordings", released.error);
  const { data, error } = await supabase.from("projects").delete().eq("id", id).select("id");
  if (error) fail("Deleting project", error);
  return data.length > 0;
}

// Saves the project's client list. A client that keeps its name keeps its id,
// so a client filter on someone's open page keeps working.
async function replaceClients(projectId: string, clients: ClientInput[]): Promise<void> {
  const wanted = new Map<string, ClientInput>();
  for (const client of clients) {
    const name = client.name.trim();
    if (!name) continue;
    const aliases = client.aliases.map((alias) => alias.trim()).filter((alias) => alias && key(alias) !== key(name));
    const earlier = wanted.get(key(name));
    wanted.set(key(name), { name: earlier?.name ?? name, aliases: [...new Set([...(earlier?.aliases ?? []), ...aliases])] });
  }

  const { data: current, error } = await supabase.from("project_clients").select("id,name").eq("project_id", projectId);
  if (error) fail("Loading clients", error);
  const existing = new Map(current.map((client) => [key(client.name), client.id as string]));

  const gone = current.filter((client) => !wanted.has(key(client.name))).map((client) => client.id);
  if (gone.length > 0) {
    const removed = await supabase.from("project_clients").delete().in("id", gone);
    if (removed.error) fail("Removing clients", removed.error);
  }
  for (const [name, client] of wanted) {
    const id = existing.get(name);
    const saved = id
      ? await supabase.from("project_clients").update(client).eq("id", id)
      : await supabase.from("project_clients").insert({ ...client, project_id: projectId });
    if (saved.error) fail("Saving client", saved.error);
  }
}

// --- Import from a .csv / .tsv table ------------------------------------------

export type ImportResult = { projectsAdded: number; projectsUpdated: number; clientsAdded: number; skippedRows: number };
// What a preview shows per project of the file.
export type ImportPreviewProject = {
  name: string;
  status: "new" | "updated" | "unchanged";
  clients: { name: string; aliases: string[]; isNew: boolean; newAliases: string[] }[];
};
export type ImportPreview = ImportResult & { projects: ImportPreviewProject[] };
const MAX_ROWS = 2000;
const MAX_NAME = 120;

// Columns: Project, Client, Other spellings (separated by ";" or "|").
// A header row is optional. Nothing is removed: existing projects and clients
// stay, new ones are added, new spellings are added to existing clients.
export async function importProjects(text: string, format: "csv" | "tsv"): Promise<ImportResult> {
  const { result, groups, existing } = await readImport(text, format);
  for (const [name, group] of groups) {
    const project = existing.get(name);
    if (!project) {
      await createProject(group.name, group.clients);
      continue;
    }
    const kept = project.clients.map((client) => ({ name: client.name, aliases: client.aliases }));
    await updateProject(project.id, project.name, [...kept, ...group.clients]);
  }
  return result;
}

// The same reading as importProjects, but nothing is saved: what the import
// would add, per project, so the admin can check the file first.
export async function previewImport(text: string, format: "csv" | "tsv"): Promise<ImportPreview> {
  const { result, groups, existing } = await readImport(text, format);
  const projects: ImportPreviewProject[] = [];
  for (const [name, group] of groups) {
    const project = existing.get(name);
    const known = new Map((project?.clients ?? []).map((client) => [key(client.name), client]));
    // Rows of the same client are shown once, their spellings together.
    const merged = new Map<string, { name: string; aliases: string[] }>();
    for (const client of group.clients) {
      const entry = merged.get(key(client.name)) ?? { name: client.name, aliases: [] };
      for (const alias of client.aliases) if (!entry.aliases.some((a) => key(a) === key(alias))) entry.aliases.push(alias);
      merged.set(key(client.name), entry);
    }
    const clients = [...merged.values()].map((client) => {
      const old = known.get(key(client.name));
      const oldAliases = new Set((old?.aliases ?? []).map(key));
      return { ...client, isNew: !old, newAliases: client.aliases.filter((alias) => !oldAliases.has(key(alias))) };
    });
    const changed = clients.some((client) => client.isNew || client.newAliases.length > 0);
    projects.push({ name: project?.name ?? group.name, status: !project ? "new" : changed ? "updated" : "unchanged", clients });
  }
  return { ...result, projects };
}

// Reads the file and counts what the import does, against the projects saved now.
async function readImport(text: string, format: "csv" | "tsv") {
  const rows = parseTable(text, format === "tsv" ? "\t" : ",").slice(0, MAX_ROWS + 1);
  const columns = readHeader(rows[0] ?? []);
  if (columns) rows.shift();
  const { project: projectCol, client: clientCol, other: otherCol } = columns ?? { project: 0, client: 1, other: 2 };

  const result: ImportResult = { projectsAdded: 0, projectsUpdated: 0, clientsAdded: 0, skippedRows: 0 };
  const groups = new Map<string, { name: string; clients: ClientInput[] }>();
  const existing = new Map((await loadProjects()).map((project) => [key(project.name), project]));
  for (const row of rows.slice(0, MAX_ROWS)) {
    // One cell may list several projects: "Gesher ERP Platform, Gesher Freight Platform".
    const client = names(row[clientCol], /$^/)[0] ?? "";
    let projects = names(row[projectCol], /,/);
    // No project given: the one that already has this client, else the client's name.
    if (projects.length === 0 && client) {
      const owner = [...existing.values()].find((p) => p.clients.some((c) => key(c.name) === key(client)));
      projects = [owner?.name ?? client];
    }
    if (!client) {
      result.skippedRows += 1;
      continue;
    }
    const aliases = otherCol < 0 ? [] : names(row[otherCol], /[;|]/);
    for (const project of projects) {
      const group = groups.get(key(project)) ?? { name: project, clients: [] };
      groups.set(key(project), group);
      group.clients.push({ name: client, aliases });
    }
  }

  for (const [name, group] of groups) {
    const project = existing.get(name);
    const newClients = new Set(group.clients.map((client) => key(client.name)));
    if (!project) {
      result.projectsAdded += 1;
      result.clientsAdded += newClients.size;
      continue;
    }
    for (const client of project.clients) newClients.delete(key(client.name));
    result.clientsAdded += newClients.size;
    result.projectsUpdated += 1;
  }
  return { result, groups, existing };
}

// Column positions when the first row is a header, found by name, in any
// order: "Project(s)", "Client" / "Sheet client", "Other spellings" / "Aliases".
// null when the first row is data (then: Project, Client, Other spellings).
function readHeader(cells: string[]): { project: number; client: number; other: number } | null {
  const find = (pattern: RegExp) => cells.findIndex((cell) => pattern.test(cell));
  const project = find(/project/i);
  const client = find(/client/i);
  if (client < 0) return null; // the project column is optional
  return { project, client, other: find(/spelling|alias|other/i) };
}

// The names in one cell, split by `separator`. Placeholders such as "—" or
// "-" (Slack's empty cell) and names that are too long are left out.
function names(cell: string | undefined, separator: RegExp): string[] {
  return (cell ?? "")
    .split(separator)
    .map((part) => part.trim())
    .filter((part) => /[\p{L}\p{N}]/u.test(part) && part.length <= MAX_NAME);
}

// Rows of cells. Handles quoted cells ("Chandler, Oscar"), doubled quotes
// inside them, Windows line ends and Excel's byte-order mark. Empty rows are dropped.
export function parseTable(text: string, delimiter: string): string[][] {
  const source = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  rows.push(row);
  return rows.map((cells) => cells.map((value) => value.trim())).filter((cells) => cells.some((value) => value !== ""));
}

// --- Matching recordings to projects ------------------------------------------

const MIN_TERM_LENGTH = 3; // shorter names ("Al") would match far too much
const MIN_MENTIONS = 5; // a passing mention is not a client meeting
const PAGE = 50; // recordings per read; transcripts are large

// Lower case, no accents, words separated by single spaces.
// "Óscar Sánchez" -> "oscar sanchez"; "oscar.sanchez99" -> "oscar sanchez 99".
function words(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/(\p{L})(?=\p{N})|(\p{N})(?=\p{L})/gu, "$1$2 ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// Whole words only: "oscar" is in "oscar sanchez", not in "oscarville".
const contains = (text: string, phrase: string) => ` ${text} `.includes(` ${phrase} `);

type Matcher = { client: Client; terms: string[] };

function matchers(projects: Project[]): Matcher[] {
  return projects.flatMap((project) =>
    project.clients.map((client) => ({
      client,
      terms: [...new Set([client.name, ...client.aliases].map(words))].filter((term) => term.length >= MIN_TERM_LENGTH),
    })),
  );
}

type MatchRow = {
  recording_id: number;
  project_id: string | null;
  project_status: ProjectStatus;
  client_ids: string[] | null;
  speakers: unknown;
  calendar_invitees: unknown;
  transcript: unknown;
};
type Decision = { project_id: string | null; project_status: ProjectStatus; client_ids: string[] };

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const field = (value: unknown, name: string): string => {
  const found = value && typeof value === "object" ? (value as Record<string, unknown>)[name] : undefined;
  return typeof found === "string" ? found : "";
};

// The people on the call: speakers, and invited guests' names and the part of
// their email before the "@".
function people(row: MatchRow): string[] {
  const speakers = list(row.speakers).filter((name): name is string => typeof name === "string");
  const guests = list(row.calendar_invitees).flatMap((guest) => [field(guest, "name"), field(guest, "email").split("@")[0]]);
  return [...speakers, ...guests].map(words).filter(Boolean);
}

function spoken(row: MatchRow): string {
  return words(list(row.transcript).map((line) => field(line, "text")).join(" "));
}

export function decide(row: MatchRow, all: Matcher[]): Decision {
  const names = people(row);
  let text: string | null = null; // the transcript is only read when a name was not found among the people
  const found = new Map<string, { strong: number; weak: number; clients: string[] }>();
  for (const { client, terms } of all) {
    const strong = terms.some((term) => names.some((name) => contains(name, term)));
    if (!strong) {
      text ??= spoken(row);
      const said = text;
      const mentions = terms.reduce((count, term) => count + ` ${said} `.split(` ${term} `).length - 1, 0);
      if (mentions < MIN_MENTIONS) continue;
    }
    const score = found.get(client.project_id) ?? { strong: 0, weak: 0, clients: [] };
    if (strong) score.strong += 1;
    else score.weak += 1;
    score.clients.push(client.id);
    found.set(client.project_id, score);
  }

  if (row.project_status === "manual") {
    // Keep the clients chosen by hand that are still in the project, and add any found.
    const own = all.filter(({ client }) => client.project_id === row.project_id).map(({ client }) => client.id);
    const kept = (row.client_ids ?? []).filter((id) => own.includes(id));
    const clients = [...new Set([...kept, ...(found.get(row.project_id ?? "")?.clients ?? [])])];
    return { project_id: row.project_id, project_status: "manual", client_ids: clients };
  }

  const ranked = [...found.entries()].sort(([, a], [, b]) => b.strong - a.strong || b.weak - a.weak);
  if (ranked.length === 0) return { project_id: null, project_status: "unassigned", client_ids: [] };
  const [bestId, best] = ranked[0];
  const tied = ranked.filter(([, score]) => score.strong === best.strong && score.weak === best.weak);
  if (tied.length > 1) {
    return { project_id: null, project_status: "review", client_ids: tied.flatMap(([, score]) => score.clients) };
  }
  return { project_id: bestId, project_status: best.strong > 0 ? "auto" : "unsure", client_ids: best.clients };
}

type Scope = "new" | "all";
let running = false;
let queued: Scope | null = null;

// Matches recordings in the background. "new": only recordings not matched
// since they arrived or their transcript changed. "all": every recording,
// after projects or clients were edited. Calls made during a run are merged
// into one more run afterwards.
export function scheduleMatching(scope: Scope): void {
  if (running) {
    if (queued !== "all") queued = scope;
    return;
  }
  running = true;
  void (async () => {
    let next: Scope | null = scope;
    while (next) {
      queued = null;
      try {
        await matchRecordings(next);
      } catch (err) {
        // Before projects.sql has been run there is nothing to match against.
        if (!(err instanceof MissingSchemaError)) console.error("Project matching failed:", err);
      }
      next = queued;
    }
    running = false;
  })();
}

async function matchRecordings(scope: Scope): Promise<void> {
  const all = matchers(await loadProjects());
  const matchedAt = new Date().toISOString();
  let after = 0;
  for (;;) {
    let query = supabase
      .from("recordings")
      .select("recording_id,project_id,project_status,client_ids,speakers,calendar_invitees,transcript")
      .gt("recording_id", after)
      .order("recording_id")
      .limit(PAGE);
    if (scope === "new") query = query.is("project_matched_at", null);
    const { data, error } = await query;
    if (error) fail("Loading recordings to match", error);
    if (data.length === 0) return;
    const rows = data as MatchRow[];
    await Promise.all(rows.map((row) => saveMatch(row.recording_id, decide(row, all), matchedAt)));
    after = rows[rows.length - 1].recording_id;
  }
}

async function saveMatch(recordingId: number, decision: Decision, matchedAt: string): Promise<void> {
  const manual = decision.project_status === "manual";
  // For a hand-picked project only the matched clients are refreshed, and a
  // choice made by hand while this ran always wins.
  const fields = manual ? { client_ids: decision.client_ids } : decision;
  const base = supabase.from("recordings").update({ ...fields, project_matched_at: matchedAt }).eq("recording_id", recordingId);
  const { error } = await (manual ? base.eq("project_status", "manual") : base.neq("project_status", "manual"));
  if (error) fail("Saving project match", error);
}

// Chooses a recording's project by hand, or (null) hands it back to automatic matching.
export async function setRecordingProject(
  recordingId: number,
  projectId: string | null,
  clientId: string | null = null,
  noClient = false,
): Promise<"ok" | "no_recording" | "no_project" | "no_client"> {
  let clientIds: string[] = [];
  if (projectId) {
    const { data, error } = await supabase.from("projects").select("id").eq("id", projectId).maybeSingle();
    if (error) fail("Loading project", error);
    if (!data) return "no_project";
    const clients = await supabase.from("project_clients").select("id").eq("project_id", projectId);
    if (clients.error) fail("Loading clients", clients.error);
    const ids = clients.data.map((client) => client.id as string);
    if (clientId && !ids.includes(clientId)) return "no_client";
    // From the bell only a project is chosen: a project's only client is meant.
    clientIds = clientId ? [clientId] : ids.length === 1 ? ids : [];
  }
  const fields = {
    project_id: projectId,
    // "No client" is a hand choice too, so matching leaves it alone.
    project_status: projectId || noClient ? "manual" : "unassigned",
    client_ids: clientIds,
    project_matched_at: null,
  };
  const { data, error } = await supabase.from("recordings").update(fields).eq("recording_id", recordingId).select("recording_id");
  if (error) fail("Saving project choice", error);
  if (data.length === 0) return "no_recording";
  scheduleMatching("new");
  return "ok";
}
