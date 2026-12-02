"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Typography from "@mui/material/Typography";
import { PersonAvatar } from "./person-avatar";
import { usePlayback } from "./playback";

// Index of the last line that starts at or before `time` (-1 before the first).
function lineAt(starts, time) {
  let low = 0;
  let high = starts.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (starts[middle] <= time) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
}

// The transcript, by speaker. With the app's own player running it follows
// the video: the line being spoken is marked and kept in view, and clicking
// a line or a time jumps the video there.
//
// turns: [{ speaker, timestamp, lines: [{ seconds, text }] }]
export function TranscriptView({ turns }) {
  const playback = usePlayback();
  const [active, setActive] = useState(-1);
  const [follow, setFollow] = useState(true);
  const lineRefs = useRef([]);
  const listRef = useRef(null);

  // Start time of every line, in reading order, and where each turn begins in that list.
  const { starts, offsets } = useMemo(() => {
    const all = [];
    const firsts = [];
    for (const turn of turns) {
      firsts.push(all.length);
      for (const line of turn.lines) all.push(line.seconds);
    }
    return { starts: all, offsets: firsts };
  }, [turns]);

  // Only Fathom's embedded player shares no time; then this is a plain transcript.
  const synced = Boolean(playback) && playback.mode !== "embed" && starts.some((seconds) => seconds > 0);
  const live = synced && playback.mode === "own";
  const subscribe = playback?.subscribe;

  useEffect(() => {
    if (!live || !subscribe) return;
    return subscribe((time) => setActive(lineAt(starts, time)));
  }, [live, subscribe, starts]);

  // Keep the spoken line visible while the recording plays, by scrolling the
  // transcript's own box (the page, and the video, stay where they are).
  const playing = Boolean(playback?.playing);
  useEffect(() => {
    if (!live || !follow || !playing || active < 0) return;
    const line = lineRefs.current[active];
    const list = listRef.current;
    if (!line || !list) return;
    const box = line.getBoundingClientRect();
    const frame = list.getBoundingClientRect();
    if (box.top < frame.top + 8 || box.bottom > frame.bottom - 48) {
      list.scrollBy({ top: box.top - frame.top - 72, behavior: "smooth" });
    }
  }, [active, follow, live, playing]);

  if (turns.length === 0) {
    return (
      <Typography color="textSecondary" sx={{ py: 3, textAlign: "center" }}>
        No transcript for this recording.
      </Typography>
    );
  }

  return (
    <Box>
      {synced && (
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, mb: 2, flexWrap: "wrap", maxWidth: 760 }}>
          <Typography color="textSecondary" sx={{ fontSize: 13 }}>
            Click a line to play the recording from there.
          </Typography>
          {live && (
            <FormControlLabel
              control={<Switch size="small" checked={follow} onChange={(event) => setFollow(event.target.checked)} />}
              label="Follow playback"
              slotProps={{ typography: { sx: { fontSize: 13 } } }}
              sx={{ mr: 0 }}
            />
          )}
        </Box>
      )}

      {/* Its own scroll area, sized to what is left of the screen under the player. */}
      <Box
        ref={listRef}
        tabIndex={0}
        role="group"
        aria-label="Transcript"
        sx={{
          overflowY: "auto",
          overscrollBehavior: "contain",
          maxHeight: live ? "max(320px, calc(100vh - 560px))" : "max(360px, calc(100vh - 340px))",
          // Room for the scroll bar, and the card's padding given back to it.
          pr: 2,
          mr: { xs: -1.5, sm: -2.5 },
          scrollbarWidth: "thin",
          scrollbarColor: "var(--mui-palette-divider) transparent",
          "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 4 },
        }}
      >
      <Stack spacing={2.5} sx={{ maxWidth: 760 }}>
        {turns.map((turn, turnIndex) => {
          const first = offsets[turnIndex];
          const speaking = live && active >= first && active < first + turn.lines.length;
          return (
            <Box key={turnIndex} sx={{ display: "flex", gap: 1.5, alignItems: "flex-start" }}>
              <PersonAvatar name={turn.speaker} size={30} />
              <Box sx={{ minWidth: 0 }}>
                <Box sx={{ display: "flex", alignItems: "baseline", gap: 1, flexWrap: "wrap" }}>
                  <Typography sx={{ fontSize: 14, fontWeight: 600, color: speaking ? "primary.main" : undefined }}>
                    {turn.speaker}
                  </Typography>
                  {turn.timestamp &&
                    (synced ? (
                      <ButtonBase
                        onClick={() => playback.seek(turn.lines[0].seconds)}
                        aria-label={`Play from ${turn.timestamp}`}
                        sx={{
                          fontSize: 12,
                          fontVariantNumeric: "tabular-nums",
                          color: speaking ? "primary.main" : "text.secondary",
                          borderRadius: 0.5,
                          px: 0.5,
                          mx: -0.5,
                          "&:hover": { color: "primary.main", textDecoration: "underline" },
                          "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main" },
                        }}
                      >
                        {turn.timestamp}
                      </ButtonBase>
                    ) : (
                      <Typography color="textSecondary" sx={{ fontSize: 12, fontVariantNumeric: "tabular-nums" }}>
                        {turn.timestamp}
                      </Typography>
                    ))}
                </Box>
                <Typography sx={{ fontSize: 15, lineHeight: 1.65, overflowWrap: "anywhere", mt: 0.25 }}>
                  {turn.lines.map((line, lineIndex) => {
                    const index = first + lineIndex;
                    const current = live && index === active;
                    return (
                      <Box
                        component="span"
                        key={lineIndex}
                        ref={(element) => {
                          lineRefs.current[index] = element;
                        }}
                        // The time above each turn is the keyboard way in; lines are a mouse shortcut.
                        onClick={synced ? () => playback.seek(line.seconds) : undefined}
                        sx={{
                          borderRadius: 0.5,
                          boxDecorationBreak: "clone",
                          transition: "background-color 160ms",
                          cursor: synced ? "pointer" : undefined,
                          bgcolor: current ? "rgba(var(--mui-palette-primary-mainChannel) / 0.18)" : "transparent",
                          "&:hover": synced
                            ? { bgcolor: current ? undefined : "rgba(var(--mui-palette-primary-mainChannel) / 0.08)" }
                            : undefined,
                        }}
                      >
                        {line.text}{" "}
                      </Box>
                    );
                  })}
                </Typography>
              </Box>
            </Box>
          );
        })}
      </Stack>
      </Box>
    </Box>
  );
}
