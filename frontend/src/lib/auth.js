import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

// Returns the logged-in user ({ id, email, admin }), or sends the visitor to /login.
// The token signature is verified here; the cookie alone is never trusted.
// cache() makes several components on one page share a single check.
export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  // admin decides only what the UI shows. The backend checks the role again
  // on every request, so editing this in the browser gains nothing. It comes
  // from the login token, so a role change shows here after the token
  // refreshes (within an hour) or on the next login.
  return {
    id: data.claims.sub,
    email: String(data.claims.email ?? ""),
    admin: data.claims.app_metadata?.role === "admin",
    manager: data.claims.app_metadata?.role === "manager",
  };
});

// Access token for calling the Node backend. Server-side only.
export async function getAccessToken() {
  const supabase = await createClient();
  const { data: verified } = await supabase.auth.getClaims();
  if (!verified?.claims) redirect("/login");
  const { data } = await supabase.auth.getSession();
  if (!data.session) redirect("/login");
  return data.session.access_token;
}
