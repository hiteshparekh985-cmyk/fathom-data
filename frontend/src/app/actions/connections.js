"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { api, isApiError, isNetworkError, publicApi } from "@/lib/api";
import { isInviteToken, OAUTH_INVITE_COOKIE, OAUTH_STATE_COOKIE, oauthCookieOptions } from "@/lib/fathom-oauth";

// Starts connecting a Fathom account: asks the backend where to send the
// browser, remembers the anti-forgery state in a cookie, and goes there.
export async function connectFathom() {
  let start;
  try {
    start = await api("/api/connections/oauth/start", { method: "POST" });
  } catch (error) {
    if (isApiError(error)) redirect(`/accounts?error=${error.code === "oauth_not_configured" ? "not_configured" : "failed"}`);
    if (isNetworkError(error)) redirect("/accounts?error=failed");
    throw error;
  }

  const cookieStore = await cookies();
  cookieStore.set(OAUTH_STATE_COOKIE, start.state, oauthCookieOptions);
  // A leftover invite cookie would make the callback treat this as an invite.
  cookieStore.delete({ name: OAUTH_INVITE_COOKIE, path: oauthCookieOptions.path });
  redirect(start.url);
}

// Creates a link that someone else can open to connect their own Fathom
// account, without a login for this app. Returns { url, expiresAt } or { error }.
export async function createInviteLink() {
  try {
    return await api("/api/connections/invites", { method: "POST" });
  } catch (error) {
    if (isApiError(error) && error.code === "oauth_not_configured") {
      return { error: "The Fathom OAuth app is not set up on the backend yet." };
    }
    if (isApiError(error) || isNetworkError(error)) return { error: "Could not create the link. Please try again." };
    throw error;
  }
}

// Used on the invite page, by a visitor who is NOT logged in. The invite in
// the form is the only credential; the backend verifies it.
export async function acceptInvite(formData) {
  const invite = formData.get("invite");
  if (!isInviteToken(invite)) redirect("/connect/result?status=invalid");

  let start;
  try {
    start = await publicApi("/public/invites/start", { invite });
  } catch (error) {
    if (isApiError(error)) redirect(`/connect/result?status=${error.code === "invalid_invite" ? "invalid" : "failed"}`);
    if (isNetworkError(error)) redirect("/connect/result?status=failed");
    throw error;
  }

  const cookieStore = await cookies();
  cookieStore.set(OAUTH_STATE_COOKIE, start.state, oauthCookieOptions);
  cookieStore.set(OAUTH_INVITE_COOKIE, invite, oauthCookieOptions);
  redirect(start.url);
}

// Recent syncs of one account: { items } , { migration: true } when the
// history table has not been created yet, or { error }.
export async function getSyncHistory(connectionId) {
  try {
    const data = await api(`/api/connections/${encodeURIComponent(connectionId)}/history`);
    return { items: data.items };
  } catch (error) {
    if (isApiError(error) && error.code === "migration_required") return { migration: true };
    if (isApiError(error) || isNetworkError(error)) return { error: "Could not load the sync history. Please try again." };
    throw error;
  }
}

// Returns { ok: true } or { error: "..." } for the dialog to show.
export async function disconnectFathom(connectionId) {
  try {
    await api(`/api/connections/${encodeURIComponent(connectionId)}`, { method: "DELETE" });
    return { ok: true };
  } catch (error) {
    if (isApiError(error) && error.code === "managed_in_env") {
      return { error: "This account is set in the backend .env file and must be removed there." };
    }
    if (isApiError(error) || isNetworkError(error)) return { error: "Could not disconnect the account. Please try again." };
    throw error;
  }
}
