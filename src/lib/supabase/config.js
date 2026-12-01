// Shared by the proxy and the server client. These variables have no
// NEXT_PUBLIC_ prefix on purpose: Supabase is only ever called from the
// server, so nothing about it is shipped to the browser.
export function supabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be set in frontend/.env");
  }
  return { url, key };
}

// Session cookies are httpOnly so page JavaScript (and any XSS) cannot read the tokens.
export function hardenCookie(options) {
  return {
    ...options,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
  };
}
