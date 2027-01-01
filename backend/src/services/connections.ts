import { fathomAccounts } from "../config/env.js";
import { decrypt, encrypt } from "../lib/crypto.js";
import { listMeetings, type FathomAuth } from "../lib/fathom.js";
import { OAuthRejectedError, refreshTokens, type TokenSet } from "../lib/fathom-oauth.js";
import { supabase } from "../lib/supabase.js";

const TABLE = "fathom_connections";
const REFRESH_EARLY_MS = 60 * 1000;

export type Connection = {
  id: string;
  auth_type: "oauth" | "api_key";
  label: string | null;
  fathom_user_email: string | null;
  fathom_user_name: string | null;
  access_token: string | null;
  refresh_token: string | null;
  expires_at: string | null;
  connection_status: "active" | "expired" | "error";
  connected_by: string | null;
  last_synced_at: string | null;
  created_at: string;
};

// The user must reconnect this account: Fathom no longer accepts its tokens.
export class ConnectionExpiredError extends Error {}

// What the frontend may see. Never includes tokens.
export function toPublic(connection: Connection) {
  return {
    id: connection.id,
    authType: connection.auth_type,
    label: connection.label,
    email: connection.fathom_user_email,
    name: connection.fathom_user_name,
    status: connection.connection_status,
    lastSyncedAt: connection.last_synced_at,
    createdAt: connection.created_at,
    // API-key accounts live in backend/.env and are removed there, not in the app.
    managedInEnv: connection.auth_type === "api_key" && fathomAccounts.some((a) => a.label === connection.label),
  };
}

// Name shown for an account: its Fathom email when known.
export function displayName(connection: Connection): string {
  return connection.fathom_user_email ?? connection.label ?? "Fathom account";
}

function check<T>(result: { data: T; error: { message: string } | null }, action: string): T {
  if (result.error) throw new Error(`${action} failed: ${result.error.message}`);
  return result.data;
}

export async function loadConnections(): Promise<Connection[]> {
  const result = await supabase.from(TABLE).select("*").order("created_at", { ascending: true });
  return check(result, "Loading Fathom connections") as Connection[];
}

export async function loadConnection(id: string): Promise<Connection | null> {
  const result = await supabase.from(TABLE).select("*").eq("id", id).maybeSingle();
  return check(result, "Loading Fathom connection") as Connection | null;
}

async function update(id: string, fields: Partial<Connection>): Promise<Connection> {
  const result = await supabase
    .from(TABLE)
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .single();
  return check(result, "Updating Fathom connection") as Connection;
}

export function setStatus(id: string, status: Connection["connection_status"]) {
  return update(id, { connection_status: status });
}

export function markSynced(id: string, syncedAt: string) {
  return update(id, { last_synced_at: syncedAt, connection_status: "active" });
}

// False for an API-key account whose key was taken out of FATHOM_ACCOUNTS.
// Such an account is no longer listed or synced; the recordings already
// copied from it stay. Putting the key back brings the account back.
export function isConfigured(connection: Connection): boolean {
  return connection.auth_type !== "api_key" || fathomAccounts.some((account) => account.label === connection.label);
}

// Makes sure every account in FATHOM_ACCOUNTS has a row, so API-key accounts
// and OAuth accounts are listed, filtered and synced the same way.
export async function ensureApiKeyConnections(): Promise<void> {
  if (fathomAccounts.length === 0) return;
  const existing = (await loadConnections()).filter((c) => c.auth_type === "api_key");
  const missing = fathomAccounts.filter((account) => !existing.some((c) => c.label === account.label));
  if (missing.length === 0) return;
  const result = await supabase.from(TABLE).insert(missing.map((account) => ({ auth_type: "api_key", label: account.label })));
  check(result, "Registering API-key accounts");
}

// --- OAuth tokens -----------------------------------------------------------

type Tokens = { access: string; refresh: string; expiresAt: number };

// One shared copy of each connection's tokens. Fathom refresh tokens are
// single-use, so two copies drifting apart would lock the account out.
const tokenCache = new Map<string, Tokens>();
const refreshing = new Map<string, Promise<void>>();

function tokensOf(connection: Connection): Tokens {
  let tokens = tokenCache.get(connection.id);
  if (!tokens) {
    if (!connection.access_token || !connection.refresh_token) throw new Error("Connection has no stored tokens");
    tokens = {
      access: decrypt(connection.access_token),
      refresh: decrypt(connection.refresh_token),
      expiresAt: Date.parse(connection.expires_at ?? "") || 0,
    };
    tokenCache.set(connection.id, tokens);
  }
  return tokens;
}

function encryptedFields(tokens: Tokens) {
  return {
    access_token: encrypt(tokens.access),
    refresh_token: encrypt(tokens.refresh),
    expires_at: new Date(tokens.expiresAt).toISOString(),
  };
}

function fromTokenSet(set: TokenSet): Tokens {
  return { access: set.accessToken, refresh: set.refreshToken, expiresAt: Date.parse(set.expiresAt) };
}

// Tokens another server (they share the database) has saved since ours were
// read, or null.
async function newerTokens(connectionId: string, tokens: Tokens): Promise<Tokens | null> {
  const saved = await loadConnection(connectionId);
  if (!saved?.access_token || !saved.refresh_token) return null;
  const refresh = decrypt(saved.refresh_token);
  if (refresh === tokens.refresh) return null;
  return { access: decrypt(saved.access_token), refresh, expiresAt: Date.parse(saved.expires_at ?? "") || 0 };
}

async function refresh(connectionId: string, tokens: Tokens): Promise<void> {
  const newer = await newerTokens(connectionId, tokens);
  if (newer) {
    Object.assign(tokens, newer);
    if (tokens.expiresAt - REFRESH_EARLY_MS > Date.now()) return; // still valid: no renewal needed
  }
  let next: Tokens;
  try {
    next = fromTokenSet(await refreshTokens(tokens.refresh));
  } catch (err) {
    if (err instanceof OAuthRejectedError) {
      // The other server may have renewed it a moment ago.
      const latest = await newerTokens(connectionId, tokens);
      if (latest) {
        Object.assign(tokens, latest);
        return;
      }
      await setStatus(connectionId, "expired");
      throw new ConnectionExpiredError("Fathom no longer accepts this connection; it must be reconnected");
    }
    throw err;
  }
  // Save first: the old refresh token is already dead, so losing the new one loses the account.
  await update(connectionId, encryptedFields(next));
  Object.assign(tokens, next);
}

function refreshOnce(connectionId: string, tokens: Tokens): Promise<void> {
  let pending = refreshing.get(connectionId);
  if (!pending) {
    pending = refresh(connectionId, tokens).finally(() => refreshing.delete(connectionId));
    refreshing.set(connectionId, pending);
  }
  return pending;
}

// How to authenticate Fathom API calls for this connection.
export function authFor(connection: Connection): FathomAuth {
  if (connection.auth_type === "api_key") {
    const account = fathomAccounts.find((a) => a.label === connection.label);
    if (!account) throw new Error(`"${connection.label}" is no longer listed in FATHOM_ACCOUNTS`);
    return { headers: async () => ({ "X-Api-Key": account.apiKey }) };
  }

  const tokens = tokensOf(connection);
  return {
    async headers() {
      if (Date.now() > tokens.expiresAt - REFRESH_EARLY_MS) await refreshOnce(connection.id, tokens);
      return { Authorization: `Bearer ${tokens.access}` };
    },
    async onUnauthorized() {
      await refreshOnce(connection.id, tokens);
      return true;
    },
  };
}

export async function createOAuthConnection(tokenSet: TokenSet, userId: string): Promise<Connection> {
  const tokens = fromTokenSet(tokenSet);
  const result = await supabase
    .from(TABLE)
    .insert({ auth_type: "oauth", connected_by: userId, ...encryptedFields(tokens) })
    .select("*")
    .single();
  const connection = check(result, "Saving Fathom connection") as Connection;
  tokenCache.set(connection.id, tokens);
  return connection;
}

// Disconnects one account. Its recordings are removed with it (ON DELETE CASCADE);
// other accounts and Fathom itself are untouched.
export async function deleteConnection(id: string): Promise<void> {
  check(await supabase.from(TABLE).delete().eq("id", id), "Removing Fathom connection");
  tokenCache.delete(id);
}

// --- Whose account is this? -------------------------------------------------

// Fathom has no "who am I" endpoint. The account's email is taken from who
// recorded its most recent meetings (recorded_by), which Fathom does return.
// Returns the connection to keep using: when this Fathom account was already
// connected, the new tokens are moved onto the existing connection instead.
export async function identify(connection: Connection): Promise<Connection> {
  const page = await listMeetings(authFor(connection));
  const counts = new Map<string, { name: string | null; count: number }>();
  for (const meeting of page.items) {
    const email = meeting.recorded_by?.email?.toLowerCase();
    if (!email) continue;
    const entry = counts.get(email) ?? { name: meeting.recorded_by?.name ?? null, count: 0 };
    entry.count += 1;
    counts.set(email, entry);
  }
  const top = [...counts.entries()].sort((a, b) => b[1].count - a[1].count)[0];
  if (!top) return connection; // no recordings yet: stays "unknown" until one exists

  const [email, { name }] = top;

  if (connection.auth_type === "oauth") {
    const duplicate = (await loadConnections()).find(
      (other) => other.id !== connection.id && other.auth_type === "oauth" && other.fathom_user_email?.toLowerCase() === email,
    );
    if (duplicate) {
      const tokens = tokensOf(connection);
      const kept = await update(duplicate.id, {
        ...encryptedFields(tokens),
        connection_status: "active",
        connected_by: connection.connected_by,
      });
      tokenCache.set(kept.id, tokens);
      await deleteConnection(connection.id);
      return kept;
    }
  }

  return update(connection.id, { fathom_user_email: email, fathom_user_name: name });
}
