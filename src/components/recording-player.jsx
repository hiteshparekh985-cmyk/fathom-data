"use client";

import { useEffect, useRef, useState } from "react";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import CircularProgress from "@mui/material/CircularProgress";
import Typography from "@mui/material/Typography";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import { usePlayback } from "./playback";

// Fathom's share links look like https://fathom.video/share/<token>. The same
// token opens Fathom's own embeddable player. Anything else is not embedded.
const SHARE_URL = /^https:\/\/fathom\.video\/share\/([A-Za-z0-9_-]{8,128})$/;

const SKIP_SECONDS = 10;

function embedUrlOf(shareUrl) {
  const token = typeof shareUrl === "string" ? shareUrl.match(SHARE_URL)?.[1] : null;
  return token ? `https://fathom.video/embed/${token}?autoplay=1` : null;
}

// Plays the recording inside the app. Nothing is loaded until play is pressed.
//
// First choice is the app's own player, fed through /recordings/<id>/media,
// because only that one can tell the transcript where it is. That stream is
// not part of Fathom's public API, so if it ever stops working the player
// switches to Fathom's embedded player (same video, but no transcript sync).
export function RecordingPlayer({ recordingId, shareUrl, title, duration }) {
  const playback = usePlayback();
  const { mode, setMode, setPlaying, startRequests, report, attach } = playback;
  const [loading, setLoading] = useState(false);
  const videoRef = useRef(null);
  const embedUrl = embedUrlOf(shareUrl);
  const started = mode !== "idle";

  // The transcript asked to play from some point before the player started.
  // (Adjusting state while rendering, as React recommends over an effect.)
  const [seenRequests, setSeenRequests] = useState(startRequests);
  if (startRequests !== seenRequests) {
    setSeenRequests(startRequests);
    if (mode === "idle") {
      setMode("own");
      setLoading(true);
    }
  }

  const start = () => {
    setMode("own");
    setLoading(true);
  };

  useEffect(() => {
    if (mode !== "own") return;
    const video = videoRef.current;
    const source = `/recordings/${recordingId}/media/playlist.m3u8`;
    let hls = null;
    let cancelled = false;
    let recovered = false;

    const giveUp = () => {
      if (cancelled) return;
      attach(null);
      setLoading(false);
      setPlaying(false);
      setMode("embed");
    };
    const ready = () => {
      if (cancelled) return;
      attach(video);
      setLoading(false);
      video.play().catch(() => {});
    };

    // Left / right arrow: 10 seconds back / forward, from anywhere on the page
    // except while typing or using another control that needs the arrows.
    const onKey = (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      const busy =
        target instanceof HTMLElement &&
        target !== video &&
        (target.isContentEditable || target.closest("input, textarea, select, [role=tab], [role=tablist], [role=slider], [role=listbox], [role=menu], [role=dialog]"));
      if (busy || !Number.isFinite(video.duration)) return;
      // Also stops the browser's own (smaller) step when the video has focus.
      event.preventDefault();
      event.stopPropagation();
      const step = event.key === "ArrowRight" ? SKIP_SECONDS : -SKIP_SECONDS;
      video.currentTime = Math.min(Math.max(video.currentTime + step, 0), video.duration);
    };
    document.addEventListener("keydown", onKey, true);

    const onTime = () => report(video.currentTime);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    video.addEventListener("timeupdate", onTime);
    video.addEventListener("seeking", onTime);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("ended", onPause);

    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      // Safari plays this kind of stream by itself.
      video.src = source;
      video.addEventListener("loadedmetadata", ready, { once: true });
      video.addEventListener("error", giveUp, { once: true });
    } else {
      import("hls.js").then(({ default: Hls }) => {
        if (cancelled) return;
        if (!Hls.isSupported()) return giveUp();
        // No worker: the site's security policy does not allow blob workers.
        hls = new Hls({ enableWorker: false, maxBufferLength: 30, maxMaxBufferLength: 60 });
        hls.on(Hls.Events.MANIFEST_PARSED, ready);
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) {
            recovered = true;
            hls.recoverMediaError();
            return;
          }
          giveUp();
        });
        hls.loadSource(source);
        hls.attachMedia(video);
      }, giveUp);
    }

    return () => {
      cancelled = true;
      document.removeEventListener("keydown", onKey, true);
      attach(null);
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("seeking", onTime);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("ended", onPause);
      hls?.destroy();
    };
  }, [mode, recordingId, attach, report, setMode, setPlaying]);

  if (!embedUrl) return null;

  return (
    <Box
      data-player
      sx={{
        // Part of the page: it scrolls away with everything else and never covers the text.
        position: "relative",
        // Big while it invites you to play; compact once it runs, so most of the
        // screen is left for the transcript. Full screen is one click in the controls.
        width: started ? "min(100%, calc(min(36vh, 340px) * 16 / 9))" : "100%",
        aspectRatio: "16 / 9",
        maxHeight: started ? undefined : "62vh",
        transition: "width 220ms ease",
        mb: 3,
        borderRadius: 1.5,
        overflow: "hidden",
        bgcolor: "#0b1220",
        border: 1,
        borderColor: "divider",
      }}
    >
      {mode === "own" && (
        <>
          <Box
            component="video"
            ref={videoRef}
            controls
            playsInline
            aria-label={`Recording: ${title}`}
            sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", bgcolor: "#000" }}
          />
          {loading && (
            <Box sx={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
              <CircularProgress sx={{ color: "#fff" }} />
            </Box>
          )}
        </>
      )}

      {mode === "embed" && (
        <Box
          component="iframe"
          src={embedUrl}
          title={`Recording: ${title}`}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="no-referrer"
          sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }}
        />
      )}

      {mode === "idle" && (
        <ButtonBase
          onClick={start}
          aria-label={`Play recording: ${title}`}
          sx={{
            position: "absolute",
            inset: 0,
            width: "100%",
            flexDirection: "column",
            gap: 1.5,
            color: "#fff",
            background: "radial-gradient(90% 90% at 50% 40%, rgba(45,212,191,0.16), transparent 70%)",
            "&:hover .play": { transform: "scale(1.06)", bgcolor: "#fff" },
            "&.Mui-focusVisible .play": { outline: "3px solid #5eead4", outlineOffset: 3 },
          }}
        >
          <Box
            className="play"
            sx={{
              width: 72,
              height: 72,
              borderRadius: "50%",
              display: "grid",
              placeItems: "center",
              bgcolor: "rgba(255,255,255,0.92)",
              color: "#0b1220",
              transition: "transform 140ms, background-color 140ms",
            }}
          >
            <PlayArrowRoundedIcon sx={{ fontSize: 44 }} />
          </Box>
          <Typography sx={{ fontSize: 14, fontWeight: 600, color: "rgba(255,255,255,0.85)" }}>
            Play recording{duration ? ` · ${duration}` : ""}
          </Typography>
        </ButtonBase>
      )}
    </Box>
  );
}
