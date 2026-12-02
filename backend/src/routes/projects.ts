import { Router, type Request, type RequestHandler, type Response } from "express";
import { z } from "zod";
import { validateBody } from "../middleware/validate.js";
import { isAdmin, isManager, requireAdmin, requireProjectEditor } from "../middleware/auth.js";
import { approveChange, myChanges, pendingChanges, rejectChange, RequestGoneError, requestChange } from "../services/project-changes.js";
import { canSee, scopeOf } from "../services/access.js";
import { loadMembers, setMembers, UnknownUserError } from "../services/members.js";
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
// re-matches all recordings in the background. Everyone reads only the
// projects they may see (services/access.ts). Admins add, edit, delete and
// import directly; managers may only *request* a new project or an edit to
// one of their own, which waits for an admin (services/project-changes.ts).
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
      // Already decided by someone else, or its project was deleted.
      else if (err instanceof RequestGoneError) res.status(404).json({ error: "request_gone" });
      else throw err;
    }
  };
}

projects.get(
  "/",
  handle(async (_req, res) => {
    const admin = isAdmin(res.locals.user);
    const manager = isManager(res.locals.user);
    const [items, counts, scope, members, requests] = await Promise.all([
      loadProjects(),
      recordingCounts(),
      scopeOf(res.locals.user),
      // Who is in which project is for admins only.
      admin ? loadMembers() : null,
      // Admins get every request waiting for them; a manager gets their own.
      admin ? pendingChanges() : manager ? myChanges(res.locals.user.id) : [],
    ]);
    res.json({
      // Non-admins see only the projects they are members of: the other
      // projects' names and clients are confidential.
      items: items
        .filter((project) => canSee(scope, project.id))
        .map((project) => ({
          ...project,
          recordings: counts.get(project.id) ?? 0,
          ...(members ? { members: members.get(project.id) ?? [] } : {}),
        })),
      canEdit: admin,
      // A manager may request new projects and edits to their own.
      canRequest: manager,
      requests,
    });
  }),
);

projects.post(
  "/",
  requireProjectEditor,
  validateBody(projectBody),
  handle(async (req, res) => {
    if (!isAdmin(res.locals.user)) {
      // Manager: only a request; the project exists once an admin approves.
      const requestId = await requestChange(res.locals.user.id, null, req.body.name, req.body.clients);
      logActivity(res.locals.user, "project.change_requested", { type: "project", label: req.body.name }, {
        request_id: requestId,
        new_project: true,
        clients: clientNames(req.body.clients),
      });
      res.status(202).json({ pending: true });
      return;
    }
    const id = await createProject(req.body.name, req.body.clients);
    logActivity(res.locals.user, "project.created", { type: "project", id, label: req.body.name }, { clients: clientNames(req.body.clients) });
    scheduleMatching("all");
    res.status(201).json({ id });
  }),
);

projects.put(
  "/:id",
  requireProjectEditor,
  validateBody(projectBody),
  handle(async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    if (!isAdmin(res.locals.user)) {
      // Manager: only for their own projects (others answer like missing
      // ones), and only as a request that waits for an admin.
      const scope = await scopeOf(res.locals.user);
      const project = id.success && canSee(scope, id.data) ? await findProject(id.data) : undefined;
      if (!id.success || !project) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      const requestId = await requestChange(res.locals.user.id, id.data, req.body.name, req.body.clients);
      logActivity(res.locals.user, "project.change_requested", { type: "project", id: id.data, label: project.name }, {
        request_id: requestId,
        ...(project.name !== req.body.name ? { rename_to: req.body.name } : {}),
        clients: clientNames(req.body.clients),
      });
      res.status(202).json({ pending: true });
      return;
    }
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
  requireAdmin,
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

// An admin decides a manager's request. Approving applies it and matches
// all recordings again, exactly like an admin's own edit.
projects.post(
  "/changes/:id/approve",
  requireAdmin,
  handle(async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success) throw new RequestGoneError();
    const { request, projectId } = await approveChange(id.data, res.locals.user.id);
    logActivity(res.locals.user, "project.change_approved", { type: "project", id: projectId, label: request.name }, {
      request_id: request.id,
      requested_by: request.requested_by_email,
      new_project: request.project_id === null,
      clients: clientNames(request.clients),
    });
    scheduleMatching("all");
    res.status(204).end();
  }),
);

projects.post(
  "/changes/:id/reject",
  requireAdmin,
  handle(async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success) throw new RequestGoneError();
    const request = await rejectChange(id.data, res.locals.user.id);
    logActivity(res.locals.user, "project.change_rejected", { type: "project", id: request.project_id, label: request.name }, {
      request_id: request.id,
      requested_by: request.requested_by_email,
    });
    res.status(204).end();
  }),
);

// Replaces a project's members (who may see its recordings). Saved apart
// from the project itself, so it can never leave a name or client change
// half done.
const membersBody = z.object({ user_ids: z.array(z.uuid()).max(500) });

projects.put(
  "/:id/members",
  requireAdmin,
  validateBody(membersBody),
  handle(async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    let result;
    try {
      result = id.success ? await setMembers(id.data, req.body.user_ids, res.locals.user.id) : null;
    } catch (err) {
      if (err instanceof UnknownUserError) {
        res.status(400).json({ error: "unknown_user" });
        return;
      }
      throw err;
    }
    if (!id.success || !result) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const project = await findProject(id.data);
    logActivity(res.locals.user, "project.members_changed", { type: "project", id: id.data, label: project?.name ?? null }, result);
    res.status(204).end();
  }),
);

projects.post(
  "/import",
  requireAdmin,
  validateBody(importBody),
  handle(async (req, res) => {
    const result = await importProjects(req.body.text, req.body.format);
    logActivity(res.locals.user, "project.imported", { type: "project" }, { format: req.body.format, result });
    scheduleMatching("all");
    res.json(result);
  }),
);
