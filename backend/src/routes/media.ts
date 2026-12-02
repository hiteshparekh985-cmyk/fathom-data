import { Readable } from "node:stream";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import express, { Router, type Response } from "express";
import { z } from "zod";
import { supabase } from "../lib/supabase.js";
import { isJpeg, MAX_THUMBNAIL_BYTES, readThumbnail, saveThumbnail } from "../services/thumbnails.js";

// Plays a recording inside the app, so the transcript can follow the video.
//
// IMPORTANT: this does not use Fathom's public API, which offers no video. It
// reads the stream behind the recording's share link, the same one Fathom's
// own web player uses. Fathom does not document it and may change it at any
// time; when that happens these routes answer 502 and the app falls back to
// Fathom's embedded player.
//
// Mounted under /api/recordings/:id/media, so only logged-in, allowed users
// reach it, and only for recordings stored in this app.
export const media = Router({ mergeParams: true });

const FATHOM = "https://fathom.video";
const STORAGE_HOST = "fathom-recording-data.storage.googleapis.com";
const SHARE_URL = /^https:\/\/fathom\.video\/share\/([A-Za-z0-9_-]{8,128})$/;
// The only thing a chunk request may name: one piece of one recording.
const CHUNK_KEY = /^chunk\/\d{1,20}\/[A-Za-z0-9_]{1,80}\.ts$/;
const TOKEN_TTL_MS = 10 * 60 * 1000;
const USER_AGENT = "Mozilla/5.0 (compatible; FathomData/1.0)";

class MediaError extends Error {
  constructor(public status: number) {
    super(`Recording media unavailable (${status})`);
  }
}

// Share token of each recording, remembered briefly: a video asks for a new
// chunk every few seconds and should not hit the database each time.
const tokens = new Map<number, { token: string; expires: number }>();

async function shareToken(idParam: unknown): Promise<string> {
  const id = z.coerce.number().int().positive().safeParse(idParam);
  if (!id.success) throw new MediaError(404);

  const cached = tokens.get(id.data);
  if (cached && cached.expires > Date.now()) return cached.token;

  const { data, error } = await supabase.from("recordings").select("share_url").eq("recording_id", id.data).maybeSingle();
  if (error) throw new Error(`Loading recording failed: ${error.message}`);
  const token = typeof data?.share_url === "string" ? data.share_url.match(SHARE_URL)?.[1] : undefined;
  if (!token) throw new MediaError(404);

  if (tokens.size > 500) tokens.clear();
  tokens.set(id.data, { token, expires: Date.now() + TOKEN_TTL_MS });
  return token;
}

function fail(res: Response, err: unknown): void {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  if (err instanceof MediaError) {
    res.status(err.status).json({ error: err.status === 404 ? "Not found" : "media_unavailable" });
    return;
  }
  console.error("Recording media failed:", err);
  res.status(502).json({ error: "media_unavailable" });
}

// The list of chunks, rewritten so that every chunk is asked from this app.
media.get("/playlist.m3u8", async (req, res) => {
  try {
    const token = await shareToken((req.params as { id?: string }).id);
    const upstream = await fetch(`${FATHOM}/share/${token}/video.m3u8`, { headers: { "User-Agent": USER_AGENT } });
    if (!upstream.ok) throw new MediaError(upstream.status === 404 ? 404 : 502);
    const text = await upstream.text();
    if (!text.startsWith("#EXTM3U")) throw new MediaError(502);

    const prefix = `/share/${token}/video_chunk?key=`;
    const lines = text.split(/\r?\n/).map((line) => {
      if (line === "" || line.startsWith("#")) return line;
      // Anything that is not a chunk of this recording means the format
      // changed; refuse rather than send the browser somewhere unexpected.
      const key = line.startsWith(prefix) ? decodeURIComponent(line.slice(prefix.length)) : "";
      if (!CHUNK_KEY.test(key)) throw new MediaError(502);
      return `chunk?key=${encodeURIComponent(key)}`;
    });

    res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
    res.setHeader("Cache-Control", "private, max-age=300");
    res.send(lines.join("\n"));
  } catch (err) {
    fail(res, err);
  }
});

// One chunk of video. Fathom answers with a short-lived link to its storage;
// the bytes are passed on from there (the browser may not fetch them itself).
media.get("/chunk", async (req, res) => {
  const abort = new AbortController();
  res.on("close", () => abort.abort());
  try {
    const key = typeof req.query.key === "string" ? req.query.key : "";
    if (!CHUNK_KEY.test(key)) throw new MediaError(404);
    const token = await shareToken((req.params as { id?: string }).id);

    const pointer = await fetch(`${FATHOM}/share/${token}/video_chunk?key=${encodeURIComponent(key)}`, {
      headers: { "User-Agent": USER_AGENT },
      redirect: "manual",
      signal: abort.signal,
    });
    const location = pointer.headers.get("location");
    if (pointer.status < 300 || pointer.status >= 400 || !location) throw new MediaError(pointer.status === 404 ? 404 : 502);
    const target = new URL(location);
    // Never follow the redirect anywhere but Fathom's recording storage.
    if (target.protocol !== "https:" || target.hostname !== STORAGE_HOST) throw new MediaError(502);

    const range = typeof req.headers.range === "string" && /^bytes=\d*-\d*$/.test(req.headers.range) ? req.headers.range : null;
    const upstream = await fetch(target, { headers: range ? { Range: range } : {}, signal: abort.signal });
    if (!upstream.ok || !upstream.body) throw new MediaError(upstream.status === 404 ? 404 : 502);

    res.status(upstream.status === 206 ? 206 : 200);
    res.setHeader("Content-Type", "video/mp2t");
    res.setHeader("Accept-Ranges", "bytes");
    // A chunk never changes, so going back in the video does not fetch it again.
    res.setHeader("Cache-Control", "private, max-age=86400, immutable");
    for (const name of ["content-length", "content-range"]) {
      const value = upstream.headers.get(name);
      if (value) res.setHeader(name, value);
    }
    Readable.fromWeb(upstream.body as unknown as WebReadableStream)
      .on("error", () => res.destroy())
      .pipe(res);
  } catch (err) {
    if (abort.signal.aborted) return; // The viewer moved on; nothing to report.
    fail(res, err);
  }
});

// The cover image of a recording, once some browser has made one.
media.get("/thumbnail.jpg", async (req, res) => {
  try {
    const id = z.coerce.number().int().positive().safeParse((req.params as { id?: string }).id);
    const image = id.success ? await readThumbnail(id.data) : null;
    if (!image) throw new MediaError(404);
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "private, max-age=604800, immutable");
    res.send(image);
  } catch (err) {
    fail(res, err);
  }
});

// A browser hands in the cover image it made from the recording's video. Only
// a complete, small JPEG for a recording that exists is kept, and only the
// first one: an image, once stored, is never replaced this way.
media.put("/thumbnail.jpg", express.raw({ type: "image/jpeg", limit: MAX_THUMBNAIL_BYTES }), async (req, res) => {
  try {
    const id = z.coerce.number().int().positive().safeParse((req.params as { id?: string }).id);
    if (!id.success) throw new MediaError(404);
    await shareToken(id.data); // 404 unless the recording exists and has a video.
    if (!Buffer.isBuffer(req.body) || !isJpeg(req.body)) {
      res.status(400).json({ error: "Not a JPEG image" });
      return;
    }
    await saveThumbnail(id.data, req.body);
    res.status(204).end();
  } catch (err) {
    fail(res, err);
  }
});
