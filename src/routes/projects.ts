import { Router, type Request, type RequestHandler, type Response } from "express";
import { z } from "zod";
import { validateBody } from "../middleware/validate.js";
import {
  createProject,
  deleteProject,
  DuplicateNameError,
  importProjects,
  loadProjects,
  MissingSchemaError,
  recordingCounts,
  scheduleMatching,
  updateProject,
} from "../services/projects.js";
import { logActivity } from "../services/activity.js";

// The project as it was before a change, for the activity log only: when it
// can not be read, the change itself still goes ahead.
const findProject = async (id: string) => {
  try {
    return (await loadProjects()).find((project) => project.id === id);
  } catch (err) {
    console.error("Reading the project for the activity log failed:", err);
    return undefined;
  }
};
const clientNames = (clients: { name: string }[]) => clients.map((client) => client.name);

// Projects and their clients. Mounted under /api, so every route here already
// requires a logged-in user whose email is in ALLOWED_EMAILS. Every change
// re-matches all recordings in the background.
export const projects = Router();

const name = z.string().trim().min(1).max(120);
const projectBody = z.object({
  name,
  clients: z.array(z.object({ name, aliases: z.array(name).max(20).default([]) })).max(100).default([]),
});
// The file is read in the browser and sent as text (the JSON limit is 100 kB).
const importBody = z.object({ format: z.enum(["csv", "tsv"]), text: z.string().min(1).max(90_000) });

// Answers the frontend already understands instead of a generic error.
function handle(fn: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof MissingSchemaError) res.status(503).json({ error: "migration_required" });
      else if (err instanceof DuplicateNameError) res.status(409).json({ error: "duplicate_name" });
      else throw err;
    }
  };
}

projects.get(
  "/",
  handle(async (_req, res) => {
    const [items, counts] = await Promise.all([loadProjects(), recordingCounts()]);
    res.json({ items: items.map((project) => ({ ...project, recordings: counts.get(project.id) ?? 0 })) });
  }),
);

projects.post(
  "/",
  validateBody(projectBody),
  handle(async (req, res) => {
    const id = await createProject(req.body.name, req.body.clients);
    logActivity(res.locals.user, "project.created", { type: "project", id, label: req.body.name }, { clients: clientNames(req.body.clients) });
    scheduleMatching("all");
    res.status(201).json({ id });
  }),
);

projects.put(
  "/:id",
  validateBody(projectBody),
  handle(async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    const before = id.success ? await findProject(id.data) : undefined;
    if (!id.success || !(await updateProject(id.data, req.body.name, req.body.clients))) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const oldClients = clientNames(before?.clients ?? []);
    const newClients = clientNames(req.body.clients);
    logActivity(
      res.locals.user,
      "project.updated",
      { type: "project", id: id.data, label: req.body.name },
      // Without the old project there is nothing to compare with.
      before
        ? {
            ...(before.name !== req.body.name ? { renamed_from: before.name } : {}),
            clients_added: newClients.filter((name) => !oldClients.includes(name)),
            clients_removed: oldClients.filter((name) => !newClients.includes(name)),
          }
        : {},
    );
    scheduleMatching("all");
    res.status(204).end();
  }),
);

projects.delete(
  "/:id",
  handle(async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    const before = id.success ? await findProject(id.data) : undefined;
    if (!id.success || !(await deleteProject(id.data))) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    logActivity(
      res.locals.user,
      "project.deleted",
      { type: "project", id: id.data, label: before?.name ?? null },
      { clients: clientNames(before?.clients ?? []) },
    );
    scheduleMatching("all");
    res.status(204).end();
  }),
);

projects.post(
  "/import",
  validateBody(importBody),
  handle(async (req, res) => {
    const result = await importProjects(req.body.text, req.body.format);
    logActivity(res.locals.user, "project.imported", { type: "project" }, { format: req.body.format, result });
    scheduleMatching("all");
    res.json(result);
  }),
);
