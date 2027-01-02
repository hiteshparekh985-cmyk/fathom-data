"use client";

import { useSyncExternalStore } from "react";
import NextLink, { useLinkStatus } from "next/link";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import CircularProgress from "@mui/material/CircularProgress";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Skeleton from "@mui/material/Skeleton";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import PlayArrowRoundedIcon from "@mui/icons-material/PlayArrowRounded";
import { formatDuration } from "@/lib/format";
import { hueOf, initialsOf } from "@/lib/people";
import { ProjectPicker } from "./project-picker";
import { RecordingThumbnail } from "./recording-thumbnail";

const GRID = {
  display: "grid",
  gap: 2.5,
  // One card per row on phones, up to five on a wide desktop screen.
  gridTemplateColumns: {
    xs: "minmax(0, 1fr)",
    sm: "repeat(2, minmax(0, 1fr))",
    md: "repeat(3, minmax(0, 1fr))",
    lg: "repeat(4, minmax(0, 1fr))",
    xl: "repeat(5, minmax(0, 1fr))",
  },
};
const MAX_TILES = 4;

// Feedback on the clicked card while its recording page loads: the cover
// dims and shows a spinner. It runs in the browser, so it appears at once
// even when the server takes a moment. It fades in only after 100 ms, so a
// fast navigation does not flash. Must sit inside the card's link.
function PendingOverlay() {
  const { pending } = useLinkStatus();
  return (
    <Box
      aria-hidden="true"
      sx={{
        position: "absolute",
        inset: 0,
        display: "grid",
        placeItems: "center",
        bgcolor: "rgba(8, 13, 24, 0.6)",
        pointerEvents: "none",
        opacity: pending ? 1 : 0,
        transition: pending ? "opacity 150ms 100ms" : "none",
      }}
    >
      {pending && <CircularProgress size={34} thickness={4.5} sx={{ color: "#fff" }} />}
    </Box>
  );
}

// Card grid grouped by day ("Today", "Yesterday", ...), newest first.
// Days depend on the visitor's timezone, so the groups are built in the
// browser; the server sends plain placeholders of the same size.
// With grouped=false (sorting by title) the cards are shown as one flat grid.
// With sortable=true each card also has the client drop-down. `back` is added
// to the card links, so the recording page knows where to go back to.
export function RecordingList({ items, projects = [], grouped = true, sortable = false, back }) {
  const projectLabel = labeller(projects);
  const inBrowser = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  if (!inBrowser) {
    return (
      <Box sx={GRID}>
        {items.map((recording) => (
          <Skeleton
            key={recording.recording_id}
            variant="rounded"
            sx={{ borderRadius: 1.5, aspectRatio: "4 / 3.6", height: "auto" }}
          />
        ))}
      </Box>
    );
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 4.5 }}>
      {(grouped ? groupByDay(items) : [{ label: "", items }]).map((group) => (
        <Box component="section" key={group.label}>
          {group.label && (
            <Box sx={{ display: "flex", alignItems: "baseline", gap: 1, mb: 1.75 }}>
              <Typography variant="h6" component="h2">
                {group.label}
              </Typography>
              <Typography color="textSecondary" sx={{ fontSize: 13 }}>
                {group.items.length}
              </Typography>
            </Box>
          )}
          <Box sx={GRID}>
            {group.items.map((recording) => (
              <RecordingCard key={recording.recording_id} recording={recording} showDate={!grouped} project={projectLabel(recording)} picker={sortable ? projects : null} back={back} />
            ))}
          </Box>
        </Box>
      ))}
    </Box>
  );
}

// Only http(s) links are ever rendered as links.
const safeUrl = (value) => (typeof value === "string" && /^https?:\/\//i.test(value) ? value : null);

// Transcript or summary: ready, not fetched yet, or none in Fathom.
function ContentStatus({ name, available, fetched }) {
  const label = available ? name : fetched ? `No ${name.toLowerCase()}` : `${name} pending`;
  const dot = available ? "success.main" : fetched ? "text.disabled" : "warning.main";
  return (
    <Box
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.75,
        fontSize: 12,
        whiteSpace: "nowrap",
        color: available ? "text.secondary" : "text.disabled",
      }}
    >
      <Box aria-hidden="true" sx={{ width: 7, height: 7, borderRadius: "50%", bgcolor: dot }} />
      {label}
    </Box>
  );
}

function secondsBetween(start, end) {
  const seconds = (Date.parse(end) - Date.parse(start)) / 1000;
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}

// "C-Chandler-Oscar · Oscar, Varsha" for a recording, from its project and
// matched clients. null when it has no project and no clients.
function labeller(projects) {
  const projectNames = new Map(projects.map((p) => [p.id, p.name]));
  const clientNames = new Map(projects.flatMap((p) => p.clients.map((c) => [c.id, c.name])));
  return (recording) => {
    const clients = (recording.client_ids ?? []).map((id) => clientNames.get(id)).filter(Boolean).join(", ");
    let project = projectNames.get(recording.project_id) ?? "";
    // A project named after its client is not shown twice.
    const same = project.toLowerCase() === clients.toLowerCase();
    if (recording.project_status === "review") project = "Needs review";
    else if (project && recording.project_status === "unsure") project += " (unsure)";
    const label = [project, same ? "" : clients].filter(Boolean).join(" · ");
    return label || null;
  };
}

function RecordingCard({ recording, showDate, project, picker, back }) {
  // display_title: who the call was with, for calls Fathom left untitled.
  const title = recording.display_title || recording.title || recording.meeting_title || "Untitled recording";
  const duration = formatDuration(recording.recording_start_time, recording.recording_end_time);
  // People who spoke, when known; otherwise the people who were invited.
  const people = recording.speakers?.length
    ? recording.speakers
    : (recording.calendar_invitees ?? []).map((person) => person.name || person.email || "Guest");
  const tiles = people.slice(0, people.length > MAX_TILES ? MAX_TILES - 1 : MAX_TILES);
  const extra = people.length - tiles.length;
  // Under a day heading the time is enough; in a flat list show the date too.
  const time = recording.recording_start_time
    ? new Intl.DateTimeFormat(undefined, showDate ? { dateStyle: "medium", timeStyle: "short" } : { timeStyle: "short" }).format(
        new Date(recording.recording_start_time),
      )
    : "";
  const fathomUrl = safeUrl(recording.share_url) ?? safeUrl(recording.url);
  const fetched = Boolean(recording.content_synced_at);

  return (
    <Paper
      variant="outlined"
      sx={{
        minWidth: 0,
        display: "flex",
        flexDirection: "column",
        borderRadius: 1.5,
        overflow: "hidden",
        transition: "box-shadow 220ms, transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)",
        "&:hover, &:focus-within": {
          boxShadow: "0 2px 4px rgba(0, 0, 0, 0.05), 0 16px 36px rgba(0, 0, 0, 0.12)",
          transform: "translateY(-3px)",
        },
        // Keyboard focus only (Tab): a border in the theme colour, not on mouse click.
        "&:has(:focus-visible)": {
          borderColor: "primary.main",
          boxShadow: "0 0 0 1px var(--mui-palette-primary-main)",
        },
        "&:hover .play, &:focus-within .play": { opacity: 1 },
        "@media (prefers-reduced-motion: reduce)": {
          transition: "none",
          "&:hover, &:focus-within": { transform: "none" },
        },
      }}
    >
      <ButtonBase
        component={NextLink}
        href={`/recordings/${recording.recording_id}${back ? `?${back}` : ""}`}
        sx={{ display: "block", width: "100%", textAlign: "left", flexGrow: 1 }}
      >
        {/* The cover is a frame of the video; until there is one, it shows who took part. */}
        <Box
          sx={{
            position: "relative",
            aspectRatio: "16 / 9",
            bgcolor: "#0d1424",
            display: "grid",
            gap: "3px",
            p: "3px",
            gridTemplateColumns: tiles.length + (extra > 0 ? 1 : 0) > 1 ? "1fr 1fr" : "1fr",
          }}
        >
          {tiles.length === 0 && <Tile label="" hue={hueOf(String(recording.recording_id))} />}
          {tiles.map((name, index) => (
            <Tile key={index} label={initialsOf(name)} hue={hueOf(name)} />
          ))}
          {extra > 0 && <Tile label={`+${extra}`} />}

          <RecordingThumbnail
            recordingId={recording.recording_id}
            stored={Boolean(recording.has_thumbnail)}
            canMake={Boolean(recording.share_url)}
            durationSeconds={secondsBetween(recording.recording_start_time, recording.recording_end_time)}
          />

          <Box
            className="play"
            aria-hidden="true"
            sx={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              bgcolor: "rgba(8, 13, 24, 0.45)",
              opacity: 0,
              transition: "opacity 160ms",
            }}
          >
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: "50%",
                bgcolor: "rgba(255,255,255,0.95)",
                color: "#0d1424",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <PlayArrowRoundedIcon />
            </Box>
          </Box>

          <PendingOverlay />

          {duration && (
            <Box
              sx={{
                position: "absolute",
                right: 8,
                bottom: 8,
                px: 0.875,
                py: 0.25,
                borderRadius: 1,
                bgcolor: "rgba(0,0,0,0.72)",
                color: "#fff",
                fontSize: 12,
                fontWeight: 600,
                lineHeight: 1.5,
              }}
            >
              {duration}
            </Box>
          )}
        </Box>

        <Box sx={{ px: 2, pt: 1.75, pb: 1.5 }}>
          <Typography
            sx={{
              fontSize: 15,
              fontWeight: 600,
              lineHeight: 1.35,
              overflowWrap: "anywhere",
              display: "-webkit-box",
              WebkitBoxOrient: "vertical",
              WebkitLineClamp: 2,
              overflow: "hidden",
            }}
          >
            {title}
          </Typography>
          <Typography noWrap color="textSecondary" sx={{ fontSize: 13, mt: 0.5 }}>
            {[time, recording.recorded_by_name].filter(Boolean).join(" · ")}
          </Typography>
          {recording.recorded_by_email && (
            <Typography noWrap color="textSecondary" sx={{ fontSize: 12.5, mt: 0.25 }}>
              {recording.recorded_by_email}
            </Typography>
          )}
          {project && (
            <Typography noWrap color="primary" sx={{ fontSize: 12.5, mt: 0.25, fontWeight: 500 }} title={project}>
              {project}
            </Typography>
          )}
        </Box>
      </ButtonBase>

      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1.5,
          px: 2,
          py: 0.5,
          minHeight: 42,
          borderTop: 1,
          borderColor: "divider",
        }}
      >
        <ContentStatus name="Transcript" available={recording.has_transcript} fetched={fetched} />
        <ContentStatus name="Summary" available={recording.has_summary} fetched={fetched} />
        <Box sx={{ flexGrow: 1 }} />
        {fathomUrl && (
          <Tooltip title="Open in Fathom">
            <IconButton
              component="a"
              href={fathomUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${title} in Fathom`}
              size="small"
              sx={{
                mr: -0.75,
                // Keyboard focus only (Tab): ring and teal icon.
                "&.Mui-focusVisible": {
                  color: "primary.main",
                  outline: "2px solid",
                  outlineColor: "primary.main",
                },
              }}
            >
              <OpenInNewIcon sx={{ fontSize: 17 }} />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {picker && (
        <Box sx={{ px: 2, pb: 1.5 }}>
          <ProjectPicker
            key={`${recording.project_status}-${recording.project_id}-${recording.client_ids}`}
            recordingId={recording.recording_id}
            projectId={recording.project_id}
            status={recording.project_status}
            clientIds={recording.client_ids ?? []}
            projects={picker}
          />
        </Box>
      )}
    </Paper>
  );
}

function Tile({ label, hue }) {
  const colored = hue !== undefined;
  return (
    <Box
      sx={{
        borderRadius: 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        minHeight: 0,
        background: colored
          ? `linear-gradient(150deg, hsl(${hue} 28% 24%), hsl(${hue} 32% 15%))`
          : "rgba(255,255,255,0.06)",
      }}
    >
      {label && (
        <Box
          sx={{
            width: 34,
            height: 34,
            borderRadius: "50%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: "0.02em",
            color: "#fff",
            bgcolor: colored ? `hsl(${hue} 42% 44%)` : "transparent",
            boxShadow: colored ? "0 0 0 2px rgba(255,255,255,0.14)" : "none",
          }}
        >
          {label}
        </Box>
      )}
    </Box>
  );
}

function groupByDay(items) {
  const groups = [];
  for (const recording of items) {
    const label = dayLabel(recording.recording_start_time);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(recording);
    else groups.push({ label, items: [recording] });
  }
  return groups;
}

function dayLabel(value) {
  if (!value) return "Unknown date";
  const date = new Date(value);
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const daysAgo = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86400000);

  if (daysAgo === 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  if (daysAgo > 1 && daysAgo < 7) return new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(date);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(date);
}
