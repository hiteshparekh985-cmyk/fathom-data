import { oauthConfig, type OAuthConfig } from "../config/env.js";

// From Fathom's OAuth guide and official SDK. "public_api" is the only scope.
const AUTHORIZE_URL = "https://fathom.video/external/v1/oauth2/authorize";
const TOKEN_URL = "https://api.fathom.ai/external/v1/oauth2/token";
const SCOPE = "public_api";

export type TokenSet = { accessToken: string; refreshToken: string; expiresAt: string };

// Thrown when Fathom rejects the code or refresh token (revoked, expired, already used).
export class OAuthRejectedError extends Error {}

function config(): OAuthConfig {
  if (!oauthConfig) throw new Error("Fathom OAuth is not configured");
  return oauthConfig;
}

// Where the user's browser is sent to approve the connection.
export function authorizeUrl(state: string): string {
  const { clientId, redirectUri } = config();
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", SCOPE);
  url.searchParams.set("state", state);
  return url.toString();
}

export function exchangeCode(code: string): Promise<TokenSet> {
  return requestTokens({ grant_type: "authorization_code", code, redirect_uri: config().redirectUri });
}

// Fathom refresh tokens are single-use: every refresh returns a new one,
// which must be saved before the old one is forgotten.
export function refreshTokens(refreshToken: string): Promise<TokenSet> {
  return requestTokens({ grant_type: "refresh_token", refresh_token: refreshToken });
}

async function requestTokens(fields: Record<string, string>): Promise<TokenSet> {
  const { clientId, clientSecret } = config();
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...fields, client_id: clientId, client_secret: clientSecret }),
  });

  if (res.status === 400 || res.status === 401) throw new OAuthRejectedError(`Fathom rejected the ${fields.grant_type}`);
  if (!res.ok) throw new Error(`Fathom token endpoint responded ${res.status}`);

  const body = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
  if (!body.access_token || !body.refresh_token) throw new Error("Fathom token response is missing tokens");

  // Without expires_in, treat the token as short-lived; a 401 triggers a refresh anyway.
  const lifetimeSeconds = typeof body.expires_in === "number" && body.expires_in > 0 ? body.expires_in : 600;
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    expiresAt: new Date(Date.now() + lifetimeSeconds * 1000).toISOString(),
  };
}
