const isDev = process.env.NODE_ENV === "development";
// Set in frontend/.env (Next.js loads it before this file runs).
const apiUrl = process.env.NEXT_PUBLIC_API_URL;
if (!apiUrl) throw new Error("NEXT_PUBLIC_API_URL is missing in frontend/.env");

// The browser may only load code from this site and only call our own API.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  // The recording player builds the video in the browser from chunks it gets from this site.
  "media-src 'self' blob:",
  `connect-src 'self' ${apiUrl}`,
  // The only other site shown inside ours: Fathom's player, on the recording page.
  "frame-src https://fathom.video",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Development only: keep Next's badge out of the sidebar's account area.
  devIndicators: { position: "bottom-right" },
  // Development only: lets the dev server be opened through an ngrok HTTPS
  // tunnel, which Fathom's OAuth redirect needs (it refuses http://localhost).
  allowedDevOrigins: ["*.ngrok-free.app", "*.ngrok-free.dev", "*.ngrok.app", "*.ngrok.dev"],
  cacheComponents: true,
  partialPrefetching: true,
  // The repo root has its own package-lock.json (for starting both apps);
  // this tells Next.js the frontend project is this folder.
  turbopack: { root: import.meta.dirname },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
