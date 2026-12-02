import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import { hardenCookie, supabaseConfig } from "@/lib/supabase/config";

// Only for visitors who are not logged in; logged-in users are sent on.
const PUBLIC_PATHS = ["/login", "/signup"];

// Open to everyone, logged in or not: the invite pages, and the address
// Fathom sends people back to (the route itself checks who is arriving).
const isOpenPath = (pathname) => pathname === "/fathom/callback" || pathname.startsWith("/connect/");

// Runs before every page: refreshes the session cookie and redirects
// visitors who are not logged in. Pages and the backend still verify the
// user themselves; this is only the first gate.
export async function proxy(request) {
  let response = NextResponse.next({ request });
  const { url, key } = supabaseConfig();

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, hardenCookie(options));
        }
        for (const [name, value] of Object.entries(headers ?? {})) {
          response.headers.set(name, value);
        }
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const loggedIn = Boolean(data?.claims);
  const isPublic = PUBLIC_PATHS.includes(request.nextUrl.pathname);
  // A server action (background poll, button click) must never get a
  // redirect page back: Next.js can't read it and shows "An unexpected
  // response was received from the server" (e.g. a poll right after logout).
  // The action checks the login itself and sends the visitor to /login
  // properly; the backend checks every request too.
  const isServerAction = request.method === "POST" && request.headers.has("next-action");

  if (isOpenPath(request.nextUrl.pathname) || isServerAction) return response;
  // Old sign-in addresses (bookmarks, tabs left open from another app on this
  // port) do not exist here. Send them to the real entry point instead of a 404.
  if (request.nextUrl.pathname.startsWith("/auth/")) {
    return redirectTo(loggedIn ? "/dashboard" : "/login", request, response);
  }
  if (!loggedIn && !isPublic) return redirectTo("/login", request, response);
  if (loggedIn && isPublic) return redirectTo("/dashboard", request, response);
  return response;
}

// Redirect while keeping any refreshed session cookies.
function redirectTo(path, request, from) {
  const redirect = NextResponse.redirect(new URL(path, request.url));
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
