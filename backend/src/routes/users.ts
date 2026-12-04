import { Router, type Request, type RequestHandler, type Response } from "express";
import { z } from "zod";
import { validateBody } from "../middleware/validate.js";
import { logActivity } from "../services/activity.js";
import {
  AdminRuleError,
  createAppUser,
  deleteAppUser,
  EmailTakenError,
  listAppUsers,
  resetPassword,
  ROLES,
  updateAppUser,
  UserNotFoundError,
} from "../services/users.js";

// Users page: admins add, edit and delete app users. Mounted under /api with
// requireAdmin, so nothing here is reachable by anyone else. Passwords are
// generated here and returned once; Supabase keeps only a hash, so they can
// never be read back (an admin resets instead).
export const users = Router();

const createBody = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  name: z.string().trim().min(1).max(120),
  role: z.enum(ROLES),
});
const updateBody = z
  .object({ name: z.string().trim().min(1).max(120).optional(), role: z.enum(ROLES).optional() })
  .refine((body) => body.name !== undefined || body.role !== undefined);

function handle(fn: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof UserNotFoundError) res.status(404).json({ error: "user_not_found" });
      else if (err instanceof EmailTakenError) res.status(409).json({ error: "email_taken" });
      else if (err instanceof AdminRuleError) res.status(409).json({ error: err.message === "self" ? "own_account" : "last_admin" });
      else throw err;
    }
  };
}

users.get("/", async (_req, res) => {
  res.json({ items: await listAppUsers(), me: res.locals.user.id });
});

users.post(
  "/",
  validateBody(createBody),
  handle(async (req, res) => {
    const { user, password } = await createAppUser(req.body);
    logActivity(res.locals.user, "user.created", { type: "user", id: user.id, label: user.email }, { role: user.role });
    res.status(201).json({ user, password });
  }),
);

users.put(
  "/:id",
  validateBody(updateBody),
  handle(async (req, res) => {
    const { before, after } = await updateAppUser(String(req.params.id), res.locals.user.id, req.body);
    logActivity(res.locals.user, "user.updated", { type: "user", id: after.id, label: after.email }, {
      ...(before.role !== after.role ? { role: { from: before.role, to: after.role } } : {}),
      ...(before.name !== after.name ? { name: { from: before.name, to: after.name } } : {}),
    });
    res.json({ user: after });
  }),
);

users.post(
  "/:id/reset-password",
  handle(async (req, res) => {
    const { user, password } = await resetPassword(String(req.params.id));
    logActivity(res.locals.user, "user.password_reset", { type: "user", id: user.id, label: user.email });
    res.json({ password });
  }),
);

users.delete(
  "/:id",
  handle(async (req, res) => {
    const user = await deleteAppUser(String(req.params.id), res.locals.user.id);
    logActivity(res.locals.user, "user.deleted", { type: "user", id: user.id, label: user.email }, { role: user.role });
    res.status(204).end();
  }),
);
