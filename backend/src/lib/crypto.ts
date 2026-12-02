import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { encryptionKey } from "../config/env.js";

function key(): Buffer {
  if (!encryptionKey) throw new Error("TOKEN_ENCRYPTION_KEY is not set");
  return encryptionKey;
}

// AES-256-GCM. Output: "v1.<iv>.<auth tag>.<ciphertext>", each part base64url.
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), data]
    .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
    .join(".");
}

export function decrypt(stored: string): string {
  const [version, iv, tag, data] = stored.split(".");
  if (version !== "v1" || !iv || !tag || data === undefined) throw new Error("Stored token has an unknown format");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

// --- Signed tokens ------------------------------------------------------------
// Two kinds travel through browsers and come back, so both are signed here and
// checked on return:
//  - "state": the OAuth state. Binding it to whoever started the flow stops a
//    forged callback (CSRF).
//  - "invite": a link an app user creates so that someone else can connect
//    their own Fathom account without having a login for this app.

const STATE_TTL_MS = 10 * 60 * 1000;
export const INVITE_TTL_MS = 24 * 60 * 60 * 1000;

type Kind = "state" | "invite";
type Payload = { k: Kind; uid: string; exp: number; nonce: string };

function sign(payload: string): string {
  // A separate key derived from the encryption key, so the two uses never share one.
  const signingKey = createHmac("sha256", key()).update("fathom-oauth-state").digest();
  return createHmac("sha256", signingKey).update(payload).digest("base64url");
}

function createToken(kind: Kind, subject: string, ttlMs: number): string {
  const data: Payload = { k: kind, uid: subject, exp: Date.now() + ttlMs, nonce: randomBytes(16).toString("base64url") };
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

// The token's contents when it is genuine, of the given kind and not expired.
function readToken(kind: Kind, token: string): Payload | null {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;

  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Payload;
    const valid =
      data.k === kind && typeof data.uid === "string" && typeof data.nonce === "string" && typeof data.exp === "number" && data.exp > Date.now();
    return valid ? data : null;
  } catch {
    return null;
  }
}

// subject: who started the OAuth flow (an app user id, or an invite).
export function createState(subject: string): string {
  return createToken("state", subject, STATE_TTL_MS);
}

export function verifyState(state: string, subject: string): boolean {
  return readToken("state", state)?.uid === subject;
}

export function createInvite(userId: string): string {
  return createToken("invite", userId, INVITE_TTL_MS);
}

// { userId: who created the invite, id: unique per invite, expiresAt } or null.
export function readInvite(invite: string): { userId: string; id: string; expiresAt: number } | null {
  const data = readToken("invite", invite);
  return data ? { userId: data.uid, id: data.nonce, expiresAt: data.exp } : null;
}
