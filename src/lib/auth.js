import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

// Returns the logged-in user ({ id, email }), or sends the visitor to /login.
// The token signature is verified here; the cookie alone is never trusted.
// cache() makes several components on one page share a single check.
export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  return { id: data.claims.sub, email: String(data.claims.email ?? "") };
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
