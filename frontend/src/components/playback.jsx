"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

const PlaybackContext = createContext(null);

// Connects the player of a recording with its transcript: the player reports
// where it is, the transcript follows, and a click in the transcript moves
// the player.
//
// mode: "idle"  - nothing is playing yet
//       "own"   - the app's own player is running; time is known, seeking works
//       "embed" - Fathom's embedded player is shown; it shares no time
export function PlaybackProvider({ children }) {
  const [mode, setMode] = useState("idle");
  const [playing, setPlaying] = useState(false);
  // Bumped when the transcript asks for playback before the player started.
  const [startRequests, setStartRequests] = useState(0);
  const store = useRef({ time: 0, listeners: new Set(), video: null, pendingSeek: null });

  // The position changes several times a second; it is pushed to subscribers
  // directly instead of through React state, so only what changed re-renders.
  const subscribe = useCallback((listener) => {
    store.current.listeners.add(listener);
    return () => store.current.listeners.delete(listener);
  }, []);

  const report = useCallback((time) => {
    store.current.time = time;
    for (const listener of store.current.listeners) listener(time);
  }, []);

  // Called by the player with its <video> once it can be controlled (null when it goes away).
  const attach = useCallback((video) => {
    store.current.video = video;
    const pending = store.current.pendingSeek;
    if (video && pending !== null) {
      store.current.pendingSeek = null;
      video.currentTime = pending;
    }
  }, []);

  const seek = useCallback(
    (seconds) => {
      const { video } = store.current;
      if (video) {
        video.currentTime = seconds;
        video.play().catch(() => {});
        return;
      }
      // Not started yet: remember where to begin and ask the player to start.
      store.current.pendingSeek = seconds;
      report(seconds);
      setStartRequests((count) => count + 1);
    },
    [report],
  );

  const value = useMemo(
    () => ({ mode, setMode, playing, setPlaying, startRequests, subscribe, report, attach, seek, getTime: () => store.current.time }),
    [mode, playing, startRequests, subscribe, report, attach, seek],
  );

  return <PlaybackContext.Provider value={value}>{children}</PlaybackContext.Provider>;
}

// null outside a PlaybackProvider.
export function usePlayback() {
  return useContext(PlaybackContext);
}
