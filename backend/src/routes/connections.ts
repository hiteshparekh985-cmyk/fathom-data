import { Router } from "express";
import { z } from "zod";
import { oauthConfig } from "../config/env.js";
import { createInvite, createState, INVITE_TTL_MS, readInvite, verifyState } from "../lib/crypto.js";
import { authorizeUrl, exchangeCode, OAuthRejectedError } from "../lib/fathom-oauth.js";
import { supabase } from "../lib/supabase.js";
import { validateBody } from "../middleware/validate.js";
import {
  createOAuthConnection,
  deleteConnection,
  ensureApiKeyConnections,
  isConfigured,
  identify,
  loadConnection,
  loadConnections,
  toPublic,
  type Connection,
} from "../services/connections.js";
import { startSync } from "../services/sync.js";
import { loadLatestRuns, loadRuns } from "../services/sync-history.js";
import { logActivity } from "../services/activity.js";

// How a Fathom account is named in the activity log.
export const connectionTarget = (connection: Connection) => ({
  type: "connection",
  id: connection.id,
  label: connection.fathom_user_email ?? connection.label ?? null,
});

// Connected Fathom accounts. Mounted under /api, so every route here already
// requires a logged-in user whose email is in ALLOWED_EMAILS.
export const connections = Router();

// The app has a single workspace: everyone in ALLOWED_EMAILS shares the same
// connected accounts and recordings. connected_by records who added each one.

async function recordingCount(connection: Connection): Promise<number> {
  let query = supabase.from("recordings").select("recording_id", { count: "exact", head: true });
  // Same rule as the dashboard filter: an account's recordings are the ones it recorded.
  query = connection.fathom_user_email
    ? query.ilike("recorded_by_email", connection.fathom_user_email.replace(/[\\%_]/g, "\\$&"))
    : query.eq("connection_id", connection.id);
  const { count, error } = await query;
  if (error) throw new Error(`Counting recordings failed: ${error.message}`);
  return count ?? 0;
}

connections.get("/", async (_req, res) => {
  let all: Connection[];
  try {
    await ensureApiKeyConnections();
    all = (await loadConnections()).filter(isConfigured);
  } catch (err) {
    // supabase/connections.sql has not been run yet.
    if (err instanceof Error && /does not exist|schema cache/i.test(err.message)) {
      res.status(503).json({ error: "migration_required" });
      return;
    }
    throw err;
  }
  const latest = await loadLatestRuns(all.map((connection) => connection.id));
  const items = await Promise.all(
    all.map(async (connection) => ({
      ...toPublic(connection),
      recordingCount: await recordingCount(connection),
      // Why the last sync failed, when it did.
      lastError: connection.connection_status === "active" ? null : (latest.get(connection.id)?.error ?? null),
    })),
  );
  res.json({
    items,
    oauthConfigured: Boolean(oauthConfig),
    // The site Fathom sends people back to. Connecting only works when the
    // app is open on this same site, because that is where the cookies live.
    appOrigin: oauthConfig ? new URL(oauthConfig.redirectUri).origin : null,
  });
});

// When this account was synced, how much came in, and what went wrong.
connections.get("/:id/history", async (req, res) => {
  const id = z.uuid().safeParse(req.params.id);
  const connection = id.success ? await loadConnection(id.data) : null;
  if (!connection) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const runs = await loadRuns(connection.id);
  if (!runs) {
    // supabase/sync_history.sql has not been run yet.
    res.status(503).json({ error: "migration_required" });
    return;
  }
  res.json({ items: runs });
});

// Step 1 of connecting: where to send the browser, plus the state it must bring back.
connections.post("/oauth/start", (_req, res) => {
  if (!oauthConfig) {
    res.status(503).json({ error: "oauth_not_configured" });
    return;
  }
  const state = createState(res.locals.user.id);
  res.json({ url: authorizeUrl(state), state });
});

// A link that lets someone without a login for this app connect their own
// Fathom account (handled by routes/public.ts). Valid for 24 hours, one use.
connections.post("/invites", (_req, res) => {
  if (!oauthConfig) {
    res.status(503).json({ error: "oauth_not_configured" });
    return;
  }
  const invite = createInvite(res.locals.user.id);
  logActivity(res.locals.user, "invite.created", { type: "invite", id: readInvite(invite)?.id ?? null });
  // Same site as the OAuth redirect URI: that is the frontend's public HTTPS address.
  const url = new URL(`/connect/${invite}`, oauthConfig.redirectUri).toString();
  res.status(201).json({ url, expiresAt: new Date(Date.now() + INVITE_TTL_MS).toISOString() });
});

const callbackBody = z.object({
  code: z.string().min(1).max(2000),
  state: z.string().min(1).max(2000),
});

// Step 2: Fathom sent the user back with a code. Exchange it for tokens.
connections.post("/oauth/callback", validateBody(callbackBody), async (req, res) => {
  if (!oauthConfig) {
    res.status(503).json({ error: "oauth_not_configured" });
    return;
  }
  const { code, state } = req.body as z.infer<typeof callbackBody>;
  // The state must have been issued to this same user, recently, by this server.
  if (!verifyState(state, res.locals.user.id)) {
    res.status(400).json({ error: "invalid_state" });
    return;
  }

  let tokens;
  try {
    tokens = await exchangeCode(code);
  } catch (err) {
    if (!(err instanceof OAuthRejectedError)) throw err;
    res.status(400).json({ error: "code_rejected" });
    return;
  }

  let connection = await createOAuthConnection(tokens, res.locals.user.id);
  const createdId = connection.id;
  try {
    connection = await identify(connection);
  } catch (err) {
    // Connected, but the email could not be read yet. The next sync tries again.
    console.error("Could not identify the new Fathom connection:", err);
  }
  // identify() moves the tokens onto the existing connection when this
  // Fathom account was connected before.
  logActivity(res.locals.user, connection.id === createdId ? "connection.connected" : "connection.reconnected", connectionTarget(connection));

  startSync();
  res.status(201).json(toPublic(connection));
});

connections.delete("/:id", async (req, res) => {
  const id = z.uuid().safeParse(req.params.id);
  const connection = id.success ? await loadConnection(id.data) : null;
  if (!connection) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (toPublic(connection).managedInEnv) {
    // It would be re-created on the next sync; it has to be removed from .env.
    res.status(409).json({ error: "managed_in_env" });
    return;
  }
  await deleteConnection(connection.id);
  logActivity(res.locals.user, "connection.removed", connectionTarget(connection));
  res.status(204).end();
});
