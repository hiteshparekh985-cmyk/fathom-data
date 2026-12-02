import "server-only";
import { redirect } from "next/navigation";
import { getAccessToken } from "./auth";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

// Calls the Node backend as the logged-in user. Runs on the server only,
// so the access token never reaches browser JavaScript.
// On a non-2xx response it throws an Error with a numeric `status` and,
// when the backend sent one, its error `code` (e.g. "migration_required").
export async function api(path, init) {
  const token = await getAccessToken();
  try {
    return await send(path, init, { Authorization: `Bearer ${token}` });
  } catch (error) {
    // The backend no longer accepts this login: clear it and log in again.
    if (error?.status === 401) redirect("/session/ended");
    throw error;
  }
}

// Like api(), but returns the backend's raw Response without reading it:
// for passing a stream (video) on to the browser. The caller checks the status.
export async function apiStream(path, init) {
  const token = await getAccessToken();
  return fetch(`${API_URL}${path}`, { ...init, headers: { ...init?.headers, Authorization: `Bearer ${token}` } });
}

// Calls one of the backend's /public routes, which need no login
// (used by people who open an invite link). Same errors as api().
export async function publicApi(path, body) {
  return send(path, { method: "POST", body: JSON.stringify(body) }, {});
}

async function send(path, init, authHeaders) {
  let res = await request(path, init, authHeaders);
  // A read that failed on the backend's side is safe to try once more.
  if (res.status >= 500 && (init?.method ?? "GET") === "GET") {
    await new Promise((resolve) => setTimeout(resolve, 400));
    res = await request(path, init, authHeaders);
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const error = new Error(`API ${res.status}`);
    error.status = res.status;
    error.code = typeof body?.error === "string" ? body.error : "";
    // Shown in the server log only, so a failure can be traced afterwards.
    // A 401 is an ended login, which api() handles by asking to log in again.
    if (res.status !== 401) console.error(`Backend answered ${res.status}${error.code ? ` (${error.code})` : ""} for ${path.split("?")[0]}`);
    throw error;
  }
  return res.status === 204 ? null : res.json();
}

// Tells the backend's activity log about a login, logout, signup or password
// change, with that user's own token.
export async function logAuthEvent(action, accessToken) {
  if (!accessToken) return;
  await sendLog("/api/activity/auth", { action }, { Authorization: `Bearer ${accessToken}` });
}

// Same, for a failed login (nobody is logged in, so no token).
export async function logFailedLogin(email) {
  await sendLog("/public/activity/login-failed", { email }, {});
}

// Never throws and gives up after 2 seconds: a log that can not be written
// must not stop or hold up the login itself.
async function sendLog(path, body, authHeaders) {
  const init = { method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout(2000) };
  await send(path, init, authHeaders).catch(() => {});
}

function request(path, init, authHeaders) {
  return fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
      ...authHeaders,
    },
  });
}

// True for errors thrown by api() for a bad response. Anything else
// (a redirect to /login, the backend being down) should be rethrown.
export function isApiError(error) {
  return typeof error?.status === "number";
}

// True when the backend could not be reached at all.
export function isNetworkError(error) {
  return error instanceof TypeError;
}
