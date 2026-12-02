import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// The backend refused this browser's login (for example the session was
// ended from somewhere else). Forget it here and ask the visitor to log in
// again. Without this the stale cookie would keep every page failing.
export async function GET() {
  const supabase = await createClient();
  // "local": only this browser. Other devices keep their own sessions.
  await supabase.auth.signOut({ scope: "local" });
  // Relative, so the visitor stays on the address they are using.
  return new NextResponse(null, { status: 307, headers: { Location: "/login" } });
}
