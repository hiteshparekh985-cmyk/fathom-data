import type { RequestHandler } from "express";
import { env } from "../config/env.js";
import { supabase } from "../lib/supabase.js";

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

// Signing up is open to anyone, so being logged in is not enough: only
// emails listed in ALLOWED_EMAILS may see the recordings. Use after requireAuth.
export const requireAllowedEmail: RequestHandler = (_req, res, next) => {
  const email = String(res.locals.user?.email ?? "").toLowerCase();
  if (!email || !env.ALLOWED_EMAILS.includes(email)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  next();
};
