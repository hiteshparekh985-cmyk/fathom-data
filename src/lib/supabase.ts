import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";

// Server-side client. Uses the secret key, which bypasses Row Level Security,
// so it must never be sent to the frontend. Every query made with it must
// filter by the authenticated user's id itself.
export const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
