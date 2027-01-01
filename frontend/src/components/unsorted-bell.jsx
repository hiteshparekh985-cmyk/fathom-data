"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import NextLink from "next/link";
import { keyframes } from "@mui/material/styles";
import Badge from "@mui/material/Badge";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Link from "@mui/material/Link";
import Popover from "@mui/material/Popover";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import CloseIcon from "@mui/icons-material/Close";
import NotificationsNoneIcon from "@mui/icons-material/NotificationsNone";
import { getUnsorted } from "@/app/actions/recordings";
import { UNDONE } from "@/lib/events";
import { DateTime } from "./date-time";
import { ProjectPicker } from "./project-picker";

const POLL_MS = 60000;
// Notifications removed with the X, remembered in this browser only.
const HIDDEN_KEY = "fathom-hidden-notifications";

function readHidden() {
  try {
    return JSON.parse(localStorage.getItem(HIDDEN_KEY)) ?? [];
  } catch {
    return [];
  }
}

// A short swing of the bell, from its top.
const swing = keyframes`
  0%, 100% { transform: rotate(0); }
  15% { transform: rotate(28deg); }
  30% { transform: rotate(-24deg); }
  45% { transform: rotate(18deg); }
  60% { transform: rotate(-12deg); }
  75% { transform: rotate(6deg); }
`;
// Kept outside the component, so changing page does not count old items as new.
let seenIds = null;

// For admins and managers: recordings of the last 7 days with no client,
// with a client drop-down on each to map it right here.
export function UnsortedBell() {
  const [data, setData] = useState(null); // { total, items, projects }
  const [hidden, setHidden] = useState([]);
  const [rings, setRings] = useState(0);
  const [anchor, setAnchor] = useState(null);

  const load = useCallback(async () => {
    const result = await getUnsorted();
    if (result) {
      const ids = result.items.map((item) => item.recording_id);
      if (seenIds && ids.some((id) => !seenIds.has(id))) setRings((count) => count + 1);
      seenIds = new Set([...(seenIds ?? []), ...ids]);
      setHidden(readHidden());
      setData(result);
    }
  }, []);

  useEffect(() => {
    const check = () => document.visibilityState === "visible" && load();
    const first = setTimeout(check, 0);
    const timer = setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    window.addEventListener(UNDONE, load);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener(UNDONE, load);
    };
  }, [load]);

  // Next.js keeps a left page hidden rather than closing it: close the list.
  useLayoutEffect(() => () => setAnchor(null), []);

  const items = (data?.items ?? []).filter((item) => !hidden.includes(item.recording_id));
  const total = (data?.total ?? 0) - ((data?.items.length ?? 0) - items.length);
  const label = total === 1 ? "1 recording to map" : `${total} recordings to map`;

  const dismiss = (recordingId) => {
    const next = [...readHidden(), recordingId].slice(-200);
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    setHidden(next);
  };

  return (
    <>
      <Tooltip title={label}>
        <IconButton
          aria-label={label}
          onClick={(event) => {
            setAnchor(event.currentTarget);
            load();
          }}
        >
          <Badge
            badgeContent={total}
            color="warning"
            max={99}
            sx={{ "& .MuiBadge-badge": { fontSize: 10, height: 16, minWidth: 16, px: 0.5 } }}
          >
            <NotificationsNoneIcon
              key={rings} // a new key restarts the swing
              sx={{
                transformOrigin: "top center",
                // Only with notifications: starts after the page has settled, then swings twice.
                animation: total > 0 ? `${swing} 1.6s ease-in-out 0.5s 2` : "none",
                "@media (prefers-reduced-motion: reduce)": { animation: "none" },
              }}
            />
          </Badge>
        </IconButton>
      </Tooltip>

      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { width: "min(420px, calc(100vw - 24px))", mt: 1 } } }}
      >
        <Box sx={{ px: 2, py: 1.5, borderBottom: 1, borderColor: "divider" }}>
          <Typography sx={{ fontWeight: 600, fontSize: 15 }}>Recordings to map</Typography>
          <Typography color="textSecondary" sx={{ fontSize: 12.5 }}>
            From the last 7 days, with no client.
          </Typography>
        </Box>

        <Box sx={{ maxHeight: 360, overflowY: "auto" }}>
          {items.length === 0 ? (
            <Typography color="textSecondary" sx={{ px: 2, py: 3, fontSize: 13.5, textAlign: "center" }}>
              {data ? "Everything is mapped." : "Loading..."}
            </Typography>
          ) : (
            items.map((item) => (
              <Box key={item.recording_id} sx={{ px: 2, py: 1.25, borderBottom: 1, borderColor: "divider" }}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <Link
                    component={NextLink}
                    href={`/recordings/${item.recording_id}`}
                    onClick={() => setAnchor(null)}
                    underline="hover"
                    color="textPrimary"
                    noWrap
                    sx={{ flexGrow: 1, minWidth: 0, fontWeight: 600, fontSize: 14 }}
                  >
                    {item.title || "Untitled recording"}
                  </Link>
                  <IconButton size="small" aria-label="Remove notification" onClick={() => dismiss(item.recording_id)}>
                    <CloseIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                </Box>
                <Typography color="textSecondary" sx={{ fontSize: 12.5, mb: 0.75 }}>
                  <DateTime value={item.recording_start_time} />
                </Typography>
                <ProjectPicker
                  recordingId={item.recording_id}
                  projectId={null}
                  status="unassigned"
                  clientIds={[]}
                  projects={data.projects}
                  onSaved={load}
                />
              </Box>
            ))
          )}
        </Box>

        <Box sx={{ px: 2, py: 1.25 }}>
          <Link component={NextLink} href="/unmapped" onClick={() => setAnchor(null)} underline="hover" sx={{ fontSize: 13.5, fontWeight: 600 }}>
            See all unmapped
          </Link>
        </Box>
      </Popover>
    </>
  );
}
