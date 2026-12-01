import { apiStream } from "@/lib/api";

const FILES = ["playlist.m3u8", "chunk", "thumbnail.jpg"];
const PASS_ON = ["content-type", "content-length", "content-range", "accept-ranges", "cache-control"];
const MAX_THUMBNAIL_BYTES = 300 * 1024;

// Video and cover image of a recording. The browser asks this site; this site
// asks the backend as the logged-in user, and passes the bytes on. The backend
// is the one that talks to Fathom (see backend/src/routes/media.ts).
export async function GET(request, { params }) {
  const { id, file } = await params;
  if (!/^\d{1,18}$/.test(id) || !FILES.includes(file)) return new Response(null, { status: 404 });

  const key = request.nextUrl.searchParams.get("key");
  const query = file === "chunk" && key ? `?key=${encodeURIComponent(key)}` : "";
  const range = request.headers.get("range");

  let upstream;
  try {
    upstream = await apiStream(`/api/recordings/${id}/media/${file}${query}`, {
      headers: range ? { Range: range } : {},
      // Stop fetching when the viewer seeks away or leaves.
      signal: request.signal,
    });
  } catch {
    return new Response(null, { status: 502 });
  }

  const headers = new Headers();
  for (const name of PASS_ON) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  // 401 from the backend (ended login) reaches the player as a plain failure;
  // the page itself handles logging in again.
  return new Response(upstream.ok ? upstream.body : null, { status: upstream.status, headers });
}

// A cover image made in the browser from the recording's video (see
// src/lib/thumbnails.js), handed in so that it is made only once.
export async function PUT(request, { params }) {
  const { id, file } = await params;
  if (!/^\d{1,18}$/.test(id) || file !== "thumbnail.jpg") return new Response(null, { status: 404 });

  // Only this site's own pages may hand one in.
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) return new Response(null, { status: 403 });
  if (request.headers.get("content-type") !== "image/jpeg") return new Response(null, { status: 415 });

  const body = await request.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX_THUMBNAIL_BYTES) return new Response(null, { status: 413 });

  try {
    const upstream = await apiStream(`/api/recordings/${id}/media/thumbnail.jpg`, {
      method: "PUT",
      headers: { "Content-Type": "image/jpeg" },
      body,
    });
    return new Response(null, { status: upstream.status });
  } catch {
    return new Response(null, { status: 502 });
  }
}
