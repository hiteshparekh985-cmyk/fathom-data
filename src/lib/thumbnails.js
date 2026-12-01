// Makes the cover image of a recording in the browser: loads a few seconds of
// its video, takes one frame, and hands the picture to the server so it is
// made only once (see backend/src/services/thumbnails.ts). Browser only.

const WIDTH = 480;
const TIMEOUT_MS = 25000;
// One at a time: each needs a piece of video of close to a megabyte.
const MAX_ACTIVE = 2;

let active = 0;
const waiting = [];
const results = new Map();

function next() {
  if (active >= MAX_ACTIVE || waiting.length === 0) return;
  active += 1;
  const job = waiting.shift();
  job().finally(() => {
    active -= 1;
    next();
  });
}

// Resolves to an image URL, or null when no frame could be taken.
// Asking twice for the same recording does the work once.
export function makeThumbnail(recordingId, durationSeconds) {
  if (!results.has(recordingId)) {
    results.set(
      recordingId,
      new Promise((resolve) => {
        waiting.push(() => generate(recordingId, durationSeconds).then(resolve, () => resolve(null)));
        next();
      }),
    );
  }
  return results.get(recordingId);
}

async function generate(recordingId, durationSeconds) {
  const { default: Hls } = await import("hls.js");
  if (!Hls.isSupported()) return null;

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  // A moment well into the call: the first seconds are usually people joining.
  const position = durationSeconds > 30 ? Math.min(durationSeconds * 0.4, durationSeconds - 10) : 3;
  const hls = new Hls({ enableWorker: false, startPosition: position, maxBufferLength: 2, maxMaxBufferLength: 4 });

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
      const check = () => {
        if (video.readyState >= 2 && video.videoWidth > 0) {
          clearTimeout(timer);
          resolve();
        }
      };
      video.addEventListener("loadeddata", check);
      video.addEventListener("seeked", check);
      video.addEventListener("canplay", check);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        clearTimeout(timer);
        reject(new Error(data.details));
      });
      hls.loadSource(`/recordings/${recordingId}/media/playlist.m3u8`);
      hls.attachMedia(video);
    });

    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = Math.round((WIDTH * video.videoHeight) / video.videoWidth);
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.78));
    if (!blob) return null;

    // Keep it for everyone; showing it here does not depend on this working.
    fetch(`/recordings/${recordingId}/media/thumbnail.jpg`, {
      method: "PUT",
      headers: { "Content-Type": "image/jpeg" },
      body: blob,
    }).catch(() => {});
    return URL.createObjectURL(blob);
  } finally {
    hls.destroy();
  }
}
