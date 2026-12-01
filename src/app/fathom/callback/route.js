import { NextResponse } from "next/server";
import { api, isApiError, isNetworkError, publicApi } from "@/lib/api";
import { isInviteToken, OAUTH_COOKIE_PATH, OAUTH_INVITE_COOKIE, OAUTH_STATE_COOKIE } from "@/lib/fathom-oauth";

// Fathom sends the browser here after the user approves (or refuses) the
// connection. Two kinds of visitor arrive:
//  - an app user who clicked "Connect Fathom Account" (logged in), and
//  - someone who opened an invite link (not logged in; has the invite cookie).
export async function GET(request) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const state = params.get("state");
  const expected = request.cookies.get(OAUTH_STATE_COOKIE)?.value;
  const invite = request.cookies.get(OAUTH_INVITE_COOKIE)?.value;
  const invited = isInviteToken(invite);

  // Where to go next: (outcome) => path. Both cookies are always cleared.
  const finish = (outcome) => {
    const path = invited
      ? `/connect/result?status=${outcome}`
      : outcome === "connected"
        ? "/accounts?connected=1"
        : `/accounts?error=${outcome}`;
    // A relative Location keeps the visitor on the address they are using.
    // Behind a tunnel or proxy the server sees itself as localhost, so an
    // absolute URL built from the request would point at the wrong site.
    const response = new NextResponse(null, { status: 307, headers: { Location: path } });
    for (const name of [OAUTH_STATE_COOKIE, OAUTH_INVITE_COOKIE]) {
      response.cookies.set(name, "", { path: OAUTH_COOKIE_PATH, maxAge: 0 });
    }
    return response;
  };

  if (params.get("error")) return finish("denied");
  // The state must be the one this browser was given when it started.
  // The backend then checks its signature and who it was issued to.
  if (!code || !state || !expected || state !== expected) return finish("state");

  try {
    if (invited) await publicApi("/public/invites/callback", { invite, code, state });
    else await api("/api/connections/oauth/callback", { method: "POST", body: JSON.stringify({ code, state }) });
  } catch (error) {
    if (isApiError(error)) {
      const outcomes = { invalid_state: "state", invalid_invite: "invalid" };
      return finish(outcomes[error.code] ?? "failed");
    }
    if (isNetworkError(error)) return finish("failed");
    throw error;
  }
  return finish("connected");
}
