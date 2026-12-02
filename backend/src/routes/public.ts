import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { oauthConfig } from "../config/env.js";
import { createState, readInvite, verifyState } from "../lib/crypto.js";
import { authorizeUrl, exchangeCode, OAuthRejectedError } from "../lib/fathom-oauth.js";
import { validateBody } from "../middleware/validate.js";
import { createOAuthConnection, identify } from "../services/connections.js";
import { startSync } from "../services/sync.js";
import { logActivity } from "../services/activity.js";
import { connectionTarget } from "./connections.js";

// Routes that work WITHOUT an app login: someone who received an invite link
// connects their own Fathom account. The signed invite is the only credential,
// and all it allows is adding a Fathom account. Nothing can be read here.
export const publicRoutes = Router();

publicRoutes.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 120,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many requests" },
    // Counted separately below, so wrong passwords can not block invite links.
    skip: (req) => req.path === "/activity/login-failed",
  }),
);
const failedLoginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many requests" },
});

// Invites that were already used, until they would have expired anyway.
// Kept in memory: after a restart a used invite works again until it expires.
const used = new Map<string, number>();

function openInvite(token: string) {
  const now = Date.now();
  for (const [id, expiresAt] of used) if (expiresAt <= now) used.delete(id);
  const invite = readInvite(token);
  return invite && !used.has(invite.id) ? invite : null;
}

// The OAuth state of an invite flow is bound to that invite.
const subjectOf = (inviteId: string) => `invite:${inviteId}`;

const token = z.string().min(1).max(600);
const inviteBody = z.object({ invite: token });

// Is this link still usable? Lets the page say so before sending anyone to Fathom.
publicRoutes.post("/invites/check", validateBody(inviteBody), (req, res) => {
  const invite = openInvite((req.body as z.infer<typeof inviteBody>).invite);
  if (!invite || !oauthConfig) {
    res.status(404).json({ error: "invalid_invite" });
    return;
  }
  res.json({ expiresAt: new Date(invite.expiresAt).toISOString() });
});

publicRoutes.post("/invites/start", validateBody(inviteBody), (req, res) => {
  const invite = openInvite((req.body as z.infer<typeof inviteBody>).invite);
  if (!invite || !oauthConfig) {
    res.status(404).json({ error: "invalid_invite" });
    return;
  }
  const state = createState(subjectOf(invite.id));
  res.json({ url: authorizeUrl(state), state });
});

const callbackBody = z.object({ invite: token, code: z.string().min(1).max(2000), state: z.string().min(1).max(2000) });

publicRoutes.post("/invites/callback", validateBody(callbackBody), async (req, res) => {
  const body = req.body as z.infer<typeof callbackBody>;
  const invite = openInvite(body.invite);
  if (!invite || !oauthConfig) {
    res.status(404).json({ error: "invalid_invite" });
    return;
  }
  if (!verifyState(body.state, subjectOf(invite.id))) {
    res.status(400).json({ error: "invalid_state" });
    return;
  }

  // Claimed before talking to Fathom, so two requests cannot both use it.
  used.set(invite.id, invite.expiresAt);
  let tokens;
  try {
    tokens = await exchangeCode(body.code);
  } catch (err) {
    used.delete(invite.id); // nothing was connected: the link can be tried again
    if (!(err instanceof OAuthRejectedError)) throw err;
    res.status(400).json({ error: "code_rejected" });
    return;
  }

  // Recorded as connected by the app user who created the invite.
  let connection = await createOAuthConnection(tokens, invite.userId);
  try {
    connection = await identify(connection);
  } catch (err) {
    console.error("Could not identify the invited Fathom connection:", err);
  }
  // Done by someone without a login here, through an invite.
  logActivity(null, "invite.used", connectionTarget(connection), { invite_id: invite.id, invited_by: invite.userId });

  startSync();
  res.status(201).json({ connected: true });
});

// The login form reports a failed login here. Nobody is logged in yet, so
// this is open (with its own rate limit); it only ever adds a log row.
const failedLogin = z.object({ email: z.email().max(254) });
publicRoutes.post("/activity/login-failed", failedLoginLimit, validateBody(failedLogin), (req, res) => {
  const { email } = req.body as z.infer<typeof failedLogin>;
  logActivity(null, "auth.login_failed", { type: "user", label: email.toLowerCase() });
  res.status(204).end();
});
