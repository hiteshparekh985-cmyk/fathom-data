import type { RequestHandler } from "express";
import { env } from "../config/env.js";
import { supabase } from "../lib/supabase.js";
import { isProjectMember } from "../services/access.js";

// Requires "Authorization: Bearer <Supabase access token>".
// On success the verified user is available as res.locals.user.
export const requireAuth: RequestHandler = async (req, res, next) => {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  let { data, error } = await supabase.auth.getUser(token);
  // Supabase could not be reached or had a problem of its own: that says
  // nothing about the token, so try once more before giving up.
  if (error && isOutage(error)) ({ data, error } = await supabase.auth.getUser(token));
  if (error && isOutage(error)) {
    console.error("Checking the login with Supabase failed:", error.message);
    res.status(503).json({ error: "auth_unavailable" });
    return;
  }
  if (error || !data.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  res.locals.user = data.user;
  next();
};

// True when the failure is Supabase's or the network's, not a bad token.
function isOutage(error: { status?: number }): boolean {
  return !error.status || error.status >= 500 || error.status === 429;
}

// Signing up is open to anyone, so being logged in is not enough. A user
// gets in only when an admin let them: their email is in ALLOWED_EMAILS
// (the older way), they are an admin or manager (roles only set by SQL in
// Supabase), or an admin added them to at least one project. A manager with
// no projects yet still gets in, to request their first one. What anyone
// then sees is limited further by services/access.ts. Use after requireAuth.
export const requireAllowedEmail: RequestHandler = async (_req, res, next) => {
  const user = res.locals.user;
  const email = String(user?.email ?? "").toLowerCase();
  // Cheapest checks first: the database is asked only when the others fail.
  if (
    (email && env.ALLOWED_EMAILS.includes(email)) ||
    isAdmin(user) ||
    isManager(user) ||
    (user?.id && (await isProjectMember(user.id)))
  ) {
    next();
    return;
  }
  res.status(403).json({ error: "Forbidden" });
};

// Admins have app_metadata.role "admin" on their Supabase user. Only the
// server (or SQL in Supabase) can set app_metadata, never the user.
export const isAdmin = (user?: { app_metadata?: Record<string, unknown> }) => user?.app_metadata?.role === "admin";

// Managers have app_metadata.role "manager" (set the same way as admin). They
// see only their own projects like everyone else, and may *request* new
// projects and edits to their own; an admin approves before anything changes
// (services/project-changes.ts).
export const isManager = (user?: { app_metadata?: Record<string, unknown> }) => user?.app_metadata?.role === "manager";

// Admins and managers may continue (each route then decides what a manager
// may do). Use after requireAllowedEmail.
export const requireProjectEditor: RequestHandler = (_req, res, next) => {
  if (!isAdmin(res.locals.user) && !isManager(res.locals.user)) {
    res.status(403).json({ error: "admin_only" });
    return;
  }
  next();
};

// Only admins may continue. Use after requireAllowedEmail.
export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (!isAdmin(res.locals.user)) {
    res.status(403).json({ error: "admin_only" });
    return;
  }
  next();
};
