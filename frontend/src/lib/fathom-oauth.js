// Cookie holding the OAuth "state" between starting a Fathom connection and
// Fathom sending the browser back to /fathom/callback.
export const OAUTH_STATE_COOKIE = "fathom_oauth_state";

// Set as well when the connection was started from an invite link, by someone
// who is not logged in to this app. Holds the invite.
export const OAUTH_INVITE_COOKIE = "fathom_oauth_invite";

export const OAUTH_COOKIE_PATH = "/fathom/callback";

// Options for both cookies. "lax" so they come back when Fathom redirects
// the browser to us; httpOnly so page scripts can never read them.
export const oauthCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: OAUTH_COOKIE_PATH,
  maxAge: 10 * 60,
};

// Invite tokens are two base64url parts joined by a dot.
export const isInviteToken = (value) => typeof value === "string" && /^[\w-]{20,400}\.[\w-]{20,100}$/.test(value);
