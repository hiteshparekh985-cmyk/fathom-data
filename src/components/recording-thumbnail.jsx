"use client";

import { useEffect, useRef, useState } from "react";
import Box from "@mui/material/Box";
import { makeThumbnail } from "@/lib/thumbnails";

// Cover picture of a recording card: a frame of the video, laid over the
// card's placeholder. Shows nothing (the placeholder stays) until a picture
// is there, and when one cannot be made.
//
// stored: the server already has the picture. Otherwise it is made here, once
// the card scrolls into view, and saved for next time.
export function RecordingThumbnail({ recordingId, stored, canMake, durationSeconds }) {
  const [src, setSrc] = useState(stored ? `/recordings/${recordingId}/media/thumbnail.jpg` : null);
  const [shown, setShown] = useState(false);
  const marker = useRef(null);

  useEffect(() => {
    if (src || !canMake || !marker.current) return;
    let cancelled = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        makeThumbnail(recordingId, durationSeconds).then((url) => {
          if (url && !cancelled) setSrc(url);
        });
      },
      { rootMargin: "200px" },
    );
    observer.observe(marker.current);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [src, canMake, recordingId, durationSeconds]);

  if (!src) return <Box ref={marker} aria-hidden="true" sx={{ position: "absolute", inset: 0, pointerEvents: "none" }} />;

  return (
    <Box
      component="img"
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onLoad={() => setShown(true)}
      onError={() => setSrc(null)}
      sx={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        objectFit: "cover",
        bgcolor: "#0d1424",
        opacity: shown ? 1 : 0,
        transition: "opacity 240ms",
        "@media (prefers-reduced-motion: reduce)": { transition: "none" },
      }}
    />
  );
}
