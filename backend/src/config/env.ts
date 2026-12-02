import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  FRONTEND_URL: z.url().default("http://localhost:3000"),
  // Number of reverse proxies in front of the server (e.g. 1 on most hosts).
  // Needed so rate limiting sees the real client IP.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  SUPABASE_URL: z.url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),

  // Fathom OAuth app, shared by every account connected with the button.
  // All three are needed for "Connect Fathom Account" to work.
  FATHOM_OAUTH_CLIENT_ID: z.string().default(""),
  FATHOM_OAUTH_CLIENT_SECRET: z.string().default(""),
  // Must be HTTPS and exactly match the redirect URI registered in the Fathom app:
  // https://<your frontend domain>/fathom/callback
  FATHOM_OAUTH_REDIRECT_URI: z.string().default(""),
  // 32 random bytes, base64. Encrypts the stored OAuth tokens.
  TOKEN_ENCRYPTION_KEY: z.string().default(""),

  // Optional accounts connected by API key instead: "Name:api-key", comma separated.
  FATHOM_ACCOUNTS: z.string().default(""),
  // Older single-account setting, still accepted when FATHOM_ACCOUNTS is empty.
  FATHOM_API_KEY: z.string().default(""),

  // How often every connected account is synced automatically. 0 turns it off.
  SYNC_INTERVAL_MINUTES: z.coerce.number().int().min(0).max(1440).default(30),

  // Comma-separated names of your own team, as they appear in Fathom. They are
  // left out when an untitled call is named after the people on it, so the
  // title shows the client. Connected account owners are left out already.
  TEAM_MEMBERS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean),
    ),

  // Comma-separated emails that may use the app. Anyone else who signs up
  // is logged in but gets no data. Empty means nobody has access.
  ALLOWED_EMAILS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean),
    ),
});

// Print which settings are wrong, never their values.
function fail(problems: string[]): never {
  console.error("Invalid backend/.env:");
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  fail(parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`));
}

export const env = parsed.data;

// --- Token encryption key ---------------------------------------------------

function parseEncryptionKey(): Buffer | null {
  if (!env.TOKEN_ENCRYPTION_KEY) return null;
  const key = Buffer.from(env.TOKEN_ENCRYPTION_KEY, "base64");
  if (key.length !== 32) fail(["TOKEN_ENCRYPTION_KEY: must be 32 random bytes encoded as base64"]);
  return key;
}

export const encryptionKey = parseEncryptionKey();

// --- Fathom OAuth app -------------------------------------------------------

export type OAuthConfig = { clientId: string; clientSecret: string; redirectUri: string };

function parseOAuth(): OAuthConfig | null {
  const values = [env.FATHOM_OAUTH_CLIENT_ID, env.FATHOM_OAUTH_CLIENT_SECRET, env.FATHOM_OAUTH_REDIRECT_URI];
  if (values.every((value) => !value)) return null;

  const problems: string[] = [];
  if (values.some((value) => !value)) {
    problems.push("FATHOM_OAUTH_CLIENT_ID, FATHOM_OAUTH_CLIENT_SECRET and FATHOM_OAUTH_REDIRECT_URI must all be set, or all be empty");
  }
  if (env.FATHOM_OAUTH_REDIRECT_URI && !/^https:\/\/\S+$/.test(env.FATHOM_OAUTH_REDIRECT_URI)) {
    problems.push("FATHOM_OAUTH_REDIRECT_URI: must start with https:// (Fathom does not accept http)");
  }
  if (!encryptionKey) problems.push("TOKEN_ENCRYPTION_KEY: required when Fathom OAuth is configured");
  if (problems.length > 0) fail(problems);

  return {
    clientId: env.FATHOM_OAUTH_CLIENT_ID,
    clientSecret: env.FATHOM_OAUTH_CLIENT_SECRET,
    redirectUri: env.FATHOM_OAUTH_REDIRECT_URI,
  };
}

// null when the OAuth app has not been set up yet.
export const oauthConfig = parseOAuth();

// --- API-key accounts -------------------------------------------------------

export type FathomAccount = { label: string; apiKey: string };

function parseFathomAccounts(): FathomAccount[] {
  if (!env.FATHOM_ACCOUNTS.trim()) {
    return env.FATHOM_API_KEY.length >= 20 ? [{ label: "Fathom", apiKey: env.FATHOM_API_KEY }] : [];
  }

  const accounts: FathomAccount[] = [];
  const problems: string[] = [];
  for (const [index, entry] of env.FATHOM_ACCOUNTS.split(",").entries()) {
    if (!entry.trim()) continue;
    const colon = entry.indexOf(":");
    const label = entry.slice(0, colon).trim();
    const apiKey = entry.slice(colon + 1).trim();
    const where = `FATHOM_ACCOUNTS entry ${index + 1}`;
    if (colon < 1 || !label) problems.push(`${where}: must look like "Name:api-key"`);
    else if (label.length > 60) problems.push(`${where}: the name is too long (max 60 characters)`);
    else if (apiKey.length < 20) problems.push(`${where} ("${label}"): the API key is missing or too short`);
    else if (accounts.some((account) => account.label === label)) problems.push(`${where}: the name "${label}" is used twice`);
    else accounts.push({ label, apiKey });
  }
  if (problems.length > 0) fail(problems);
  return accounts;
}

export const fathomAccounts = parseFathomAccounts();
