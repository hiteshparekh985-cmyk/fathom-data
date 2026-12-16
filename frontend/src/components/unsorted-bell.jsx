"use client";

import { useCallback, useEffect, useLayoutEffect, useState, useTransition } from "react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import Badge from "@mui/material/Badge";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Link from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import Popover from "@mui/material/Popover";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import NotificationsNoneIcon from "@mui/icons-material/NotificationsNone";
import { setRecordingProject } from "@/app/actions/projects";
import { getUnsorted } from "@/app/actions/recordings";
import { DateTime } from "./date-time";

const POLL_MS = 60000;

// For admins and managers: recordings of the last 7 days that no project got,
// with a drop-down on each to sort it right here.
export function UnsortedBell() {
  const router = useRouter();
  const [data, setData] = useState(null); // { total, items, projects }
  const [anchor, setAnchor] = useState(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const load = useCallback(async () => {
    const result = await getUnsorted();
    if (result) setData(result);
  }, []);

  useEffect(() => {
    const check = () => document.visibilityState === "visible" && load();
    const first = setTimeout(check, 0);
    const timer = setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [load]);

  // Next.js keeps a left page hidden rather than closing it: close the list.
  useLayoutEffect(() => () => setAnchor(null), []);

  const assign = (recordingId, projectId) =>
    startTransition(async () => {
      setError("");
      const outcome = await setRecordingProject(recordingId, projectId);
      if (outcome.error) setError(outcome.error);
      await load();
      router.refresh();
    });

  const total = data?.total ?? 0;
  const label = total === 1 ? "1 recording to sort" : `${total} recordings to sort`;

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
            <NotificationsNoneIcon />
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
          <Typography sx={{ fontWeight: 600, fontSize: 15 }}>Recordings to sort</Typography>
          <Typography color="textSecondary" sx={{ fontSize: 12.5 }}>
            From the last 7 days, not in any project.
          </Typography>
          {error && (
            <Typography color="error" sx={{ fontSize: 12.5, mt: 0.5 }}>
              {error}
            </Typography>
          )}
        </Box>

        <Box sx={{ maxHeight: 360, overflowY: "auto" }}>
          {total === 0 ? (
            <Typography color="textSecondary" sx={{ px: 2, py: 3, fontSize: 13.5, textAlign: "center" }}>
              {data ? "Everything is sorted." : "Loading..."}
            </Typography>
          ) : (
            data.items.map((item) => (
              <Box key={item.recording_id} sx={{ px: 2, py: 1.25, borderBottom: 1, borderColor: "divider" }}>
                <Link
                  component={NextLink}
                  href={`/recordings/${item.recording_id}`}
                  onClick={() => setAnchor(null)}
                  underline="hover"
                  color="textPrimary"
                  noWrap
                  sx={{ display: "block", fontWeight: 600, fontSize: 14 }}
                >
                  {item.title || "Untitled recording"}
                </Link>
                <Typography color="textSecondary" sx={{ fontSize: 12.5, mb: 0.75 }}>
                  <DateTime value={item.recording_start_time} />
                </Typography>
                <TextField
                  select
                  size="small"
                  fullWidth
                  value=""
                  disabled={pending || data.projects.length === 0}
                  onChange={(event) => assign(item.recording_id, event.target.value)}
                  slotProps={{ select: { displayEmpty: true }, htmlInput: { "aria-label": `Project for ${item.title || "recording"}` } }}
                >
                  <MenuItem value="" disabled>
                    {data.projects.length === 0 ? "You have no projects yet" : "Choose project"}
                  </MenuItem>
                  {data.projects.map((project) => (
                    <MenuItem key={project.id} value={project.id}>
                      {project.name}
                    </MenuItem>
                  ))}
                </TextField>
              </Box>
            ))
          )}
        </Box>

        <Box sx={{ px: 2, py: 1.25 }}>
          <Link component={NextLink} href="/dashboard?project=unassigned" onClick={() => setAnchor(null)} underline="hover" sx={{ fontSize: 13.5, fontWeight: 600 }}>
            See all with no project
          </Link>
        </Box>
      </Popover>
    </>
  );
}
