import { mkdirSync, readdirSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

// Cover images of recordings: one small JPEG per recording, a frame of its
// video. Fathom's API has no thumbnails, so the first browser that shows a
// recording takes the frame from the video and hands it in (see
// routes/media.ts); after that everyone gets the stored image.
//
// Kept as files next to the backend. Losing the folder loses nothing that
// cannot be made again.
const DIR = path.resolve(process.cwd(), ".cache", "thumbnails");
export const MAX_THUMBNAIL_BYTES = 300 * 1024;

mkdirSync(DIR, { recursive: true });
const known = new Set<number>(
  readdirSync(DIR)
    .map((name) => /^(\d+)\.jpg$/.exec(name)?.[1])
    .filter((id): id is string => Boolean(id))
    .map(Number),
);

const fileOf = (recordingId: number) => path.join(DIR, `${recordingId}.jpg`);

export function hasThumbnail(recordingId: number): boolean {
  return known.has(recordingId);
}

export async function readThumbnail(recordingId: number): Promise<Buffer | null> {
  if (!known.has(recordingId)) return null;
  try {
    return await readFile(fileOf(recordingId));
  } catch {
    known.delete(recordingId);
    return null;
  }
}

// A complete JPEG and nothing else: starts and ends with the JPEG markers.
export function isJpeg(bytes: Buffer): boolean {
  return (
    bytes.length > 1024 &&
    bytes.length <= MAX_THUMBNAIL_BYTES &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff &&
    bytes[bytes.length - 2] === 0xff &&
    bytes[bytes.length - 1] === 0xd9
  );
}

// Stores the first image offered for a recording; later ones are ignored.
export async function saveThumbnail(recordingId: number, bytes: Buffer): Promise<void> {
  if (known.has(recordingId)) return;
  const file = fileOf(recordingId);
  const partial = `${file}.${process.pid}.part`;
  await writeFile(partial, bytes);
  await rename(partial, file);
  known.add(recordingId);
}
