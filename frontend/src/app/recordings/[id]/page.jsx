import { Suspense } from "react";
import { notFound } from "next/navigation";
import Markdown from "react-markdown";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import { AppShell } from "@/components/app-shell";
import { AutoRefresh } from "@/components/auto-refresh";
import { ContentTabs } from "@/components/content-tabs";
import { DateTime } from "@/components/date-time";
import { LinkButton } from "@/components/link-button";
import { PersonAvatar } from "@/components/person-avatar";
import { PlaybackProvider } from "@/components/playback";
import { ProjectPicker } from "@/components/project-picker";
import { RecordingPlayer } from "@/components/recording-player";
import { RecordingSkeleton } from "@/components/recording-skeleton";
import { TranscriptView } from "@/components/transcript-view";
import { api, isApiError, isNetworkError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { formatDuration } from "@/lib/format";

export const metadata = { title: "Recording" };

// The lists, other than Recordings, a recording can be opened from (?from=).
const PARENTS = {
  unmapped: { href: "/unmapped", label: "Unmapped recordings" },
  "no-client": { href: "/unmapped?view=none", label: "No client recordings" },
};

// The list to go back to, on the page it was left at.
async function parentOf(searchParams) {
  const { from, page } = await searchParams;
  if (!Object.hasOwn(PARENTS, from)) return { href: "/dashboard", label: "All recordings", nav: "recordings" };
  const { href, label } = PARENTS[from];
  const number = Number.parseInt(page, 10);
  const suffix = number > 1 ? `${href.includes("?") ? "&" : "?"}page=${number}` : "";
  return { href: href + suffix, label, nav: "unmapped" };
}

export default function RecordingPage({ params, searchParams }) {
  return (
    <AppShell active={parentOf(searchParams).then((parent) => parent.nav)} maxWidth={false}>
      <Suspense fallback={<Box sx={{ height: 52 }} />}>
        <BackLink searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<RecordingSkeleton />}>
        <Recording params={params} searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}

async function BackLink({ searchParams }) {
  const parent = await parentOf(searchParams);
  return (
    <LinkButton href={parent.href} color="inherit" startIcon={<ArrowBackIcon />} sx={{ mb: 2, ml: -1.5, color: "text.secondary" }}>
      {parent.label}
    </LinkButton>
  );
}

// Names of the matched clients, from all projects' clients.
function clientNames(projects, ids = []) {
  const names = new Map(projects.flatMap((p) => p.clients.map((c) => [c.id, c.name])));
  return ids.map((id) => names.get(id)).filter(Boolean);
}

async function Recording({ params, searchParams }) {
  const { id } = await params;
  // Newer / older follow all recordings, so they are hidden for the other lists.
  const fromList = (await parentOf(searchParams)).nav !== "recordings";
  if (!/^\d{1,18}$/.test(id)) notFound();
  // Only admins may move a recording to another project (the backend
  // enforces it); everyone else just sees the project's name.
  const { admin } = await getCurrentUser();

  let recording;
  let projects;
  try {
    // The project list is optional here: without it the page still works, just without the picker.
    [recording, projects] = await Promise.all([
      api(`/api/recordings/${id}`),
      api("/api/projects").then(
        (data) => data.items,
        () => null,
      ),
    ]);
  } catch (error) {
    if (isApiError(error) && error.status === 404) notFound();
    if (isApiError(error) && error.status === 403) {
      return <Alert severity="warning">Your account does not have access to the recordings.</Alert>;
    }
    if (isApiError(error) || isNetworkError(error)) {
      return <Alert severity="error">Could not load this recording. Please try again.</Alert>;
    }
    throw error;
  }

  const duration = formatDuration(recording.recording_start_time, recording.recording_end_time);
  const fathomUrl = safeUrl(recording.share_url) ?? safeUrl(recording.url);
  // People who spoke, when known; otherwise the people who were invited.
  const people = recording.speakers?.length
    ? recording.speakers
    : (recording.calendar_invitees ?? []).map((person) => person.name || person.email || "Guest");
  const actionItems = recording.action_items ?? [];
  const turns = groupBySpeaker(recording.transcript ?? []);
  // Not fetched from Fathom yet. Opening this page moved it to the front of the queue.
  const pending = !recording.content_synced_at;

  const tabs = [
    { key: "summary", label: "Summary", content: pending ? <Pending what="summary" /> : <Summary markdown={recording.summary_markdown} />, copyText: recording.summary_markdown || "" },
    ...(actionItems.length > 0
      ? [{ key: "actions", label: `Action items (${actionItems.length})`, content: <ActionItems items={actionItems} />, copyText: actionItemsText(actionItems) }]
      : []),
    { key: "transcript", label: "Transcript", content: pending ? <Pending what="transcript" /> : <TranscriptView turns={turns} />, copyText: transcriptText(turns), download: transcriptFile(recording, turns) },
  ];

  return (
    <PlaybackProvider>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        sx={{ alignItems: { sm: "flex-start" }, justifyContent: "space-between", mb: 3.5 }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h4" component="h1" sx={{ mb: 0.75, overflowWrap: "anywhere" }}>
            {recording.display_title || recording.title || recording.meeting_title || "Untitled recording"}
          </Typography>
          <Typography color="textSecondary">
            <DateTime value={recording.recording_start_time} />
            {duration && ` · ${duration}`}
          </Typography>
        </Box>
        {fathomUrl && (
          <Button
            href={fathomUrl}
            target="_blank"
            rel="noopener noreferrer"
            variant="contained"
            endIcon={<OpenInNewIcon />}
            sx={{ flexShrink: 0 }}
          >
            Watch on Fathom
          </Button>
        )}
      </Stack>

      {!fromList && <Neighbors newer={recording.neighbors?.newer} older={recording.neighbors?.older} />}

      <Box
        sx={{
          display: "grid",
          gap: 3,
          alignItems: "start",
          gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "minmax(0, 1fr) 320px" },
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <RecordingPlayer
            recordingId={recording.recording_id}
            shareUrl={recording.share_url}
            title={recording.display_title || recording.title || "Untitled recording"}
            duration={duration}
          />
          <ContentTabs tabs={tabs} />
        </Box>

        <Paper
          component="aside"
          aria-label="Recording details"
          variant="outlined"
          sx={{ borderRadius: 1.5, p: 3, position: { lg: "sticky" }, top: { lg: 24 } }}
        >
          <Stack spacing={2.5}>
            <Detail label="Recorded">
              <DateTime value={recording.recording_start_time} />
            </Detail>
            {duration && <Detail label="Duration">{duration}</Detail>}
            {recording.display_title && recording.title && <Detail label="Title in Fathom">{recording.title}</Detail>}
            {(recording.recorded_by_name || recording.recorded_by_email) && (
              <Detail label="Recorded by">
                {recording.recorded_by_name}
                {recording.recorded_by_email && (
                  <Typography color="textSecondary" sx={{ fontSize: 13, overflowWrap: "anywhere" }}>
                    {recording.recorded_by_email}
                  </Typography>
                )}
              </Detail>
            )}
            {!admin && projects && recording.project_id && (
              <Detail label="Project">{projects.find((p) => p.id === recording.project_id)?.name ?? "—"}</Detail>
            )}
            {admin && projects && recording.project_status && (
              <Detail label="Client">
                <ProjectPicker
                  key={`${recording.project_status}-${recording.project_id}-${recording.client_ids}`}
                  recordingId={recording.recording_id}
                  projectId={recording.project_id ?? ""}
                  status={recording.project_status}
                  clientIds={recording.client_ids ?? []}
                  projects={projects}
                />
              </Detail>
            )}
            {people.length > 0 && (
              <Detail label={`Participants (${people.length})`}>
                <Stack spacing={1.25} sx={{ mt: 0.75 }}>
                  {people.map((name, index) => (
                    <Box key={index} sx={{ display: "flex", alignItems: "center", gap: 1.25, minWidth: 0 }}>
                      <PersonAvatar name={name} size={26} />
                      <Typography noWrap sx={{ fontSize: 14 }}>
                        {name}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              </Detail>
            )}
          </Stack>
        </Paper>
      </Box>
    </PlaybackProvider>
  );
}

// Links to the recordings just after and just before this one in time.
function Neighbors({ newer, older }) {
  if (!newer && !older) return null;
  const link = (recording, label, icon, end) =>
    recording ? (
      <LinkButton
        href={`/recordings/${recording.recording_id}`}
        variant="outlined"
        color="inherit"
        size="small"
        startIcon={end ? undefined : icon}
        endIcon={end ? icon : undefined}
        title={recording.display_title || recording.title || "Untitled recording"}
        sx={{ color: "text.primary", bgcolor: "background.paper" }}
      >
        {label}
      </LinkButton>
    ) : (
      <span />
    );
  return (
    <Box component="nav" aria-label="Other recordings" sx={{ display: "flex", justifyContent: "space-between", gap: 1.5, mb: 2.5 }}>
      {link(newer, "Newer", <ChevronLeftIcon />, false)}
      {link(older, "Older", <ChevronRightIcon />, true)}
    </Box>
  );
}

// Only http(s) links are ever rendered as links.
function safeUrl(value) {
  return typeof value === "string" && /^https?:\/\//i.test(value) ? value : null;
}

function ExternalLink({ href, children }) {
  const url = safeUrl(href);
  if (!url) return <>{children}</>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

function Detail({ label, children }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="overline" component="div" color="textSecondary" sx={{ lineHeight: 1.6, mb: 0.25 }}>
        {label}
      </Typography>
      <Box sx={{ fontSize: 14, fontWeight: 500 }}>{children}</Box>
    </Box>
  );
}

function Summary({ markdown }) {
  if (!markdown) return <Empty>No summary for this recording.</Empty>;
  return (
    <Box
      sx={{
        fontSize: 15,
        lineHeight: 1.7,
        overflowWrap: "anywhere",
        maxWidth: 760,
        "& h1, & h2, & h3, & h4": { fontSize: 16, fontWeight: 700, lineHeight: 1.4, mt: 3.5, mb: 1 },
        "& > :first-of-type": { mt: 0 },
        "& p": { my: 1 },
        "& ul, & ol": { pl: 2.75, my: 1 },
        "& li": { mb: 0.75 },
        "& li::marker": { color: "text.disabled" },
        // Fathom links every line to its moment in the video, so links
        // read as normal text and only show as links on hover.
        "& a": { color: "inherit", textDecoration: "none" },
        "& a:hover, & a:focus-visible": { color: "primary.main", textDecoration: "underline" },
      }}
    >
      <Markdown components={{ a: ExternalLink }}>{markdown}</Markdown>
    </Box>
  );
}

function ActionItems({ items }) {
  return (
    <Stack component="ul" spacing={1.5} sx={{ listStyle: "none", p: 0, m: 0, maxWidth: 760 }}>
      {items.map((item, index) => (
        <Box component="li" key={index} sx={{ display: "flex", gap: 1.5, alignItems: "flex-start" }}>
          <Box
            aria-hidden="true"
            sx={{ mt: "5px", width: 16, height: 16, borderRadius: "5px", border: "1.5px solid", borderColor: "text.disabled", flexShrink: 0 }}
          />
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontSize: 15, lineHeight: 1.6, overflowWrap: "anywhere" }}>{item.description}</Typography>
            {item.assignee?.name && (
              <Typography color="textSecondary" sx={{ fontSize: 13 }}>
                {item.assignee.name}
              </Typography>
            )}
          </Box>
        </Box>
      ))}
    </Stack>
  );
}

// "00:03:18" -> 198. Fathom gives each line the time it starts in the recording.
function toSeconds(timestamp) {
  const parts = String(timestamp ?? "").split(":").map(Number);
  if (parts.length === 0 || parts.some((part) => !Number.isFinite(part))) return 0;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

// Joins consecutive lines by the same speaker into one turn.
function groupBySpeaker(lines) {
  const turns = [];
  for (const line of lines) {
    const speaker = line.speaker?.display_name || "Speaker";
    const entry = { seconds: toSeconds(line.timestamp), text: line.text };
    const last = turns[turns.length - 1];
    if (last?.speaker === speaker) last.lines.push(entry);
    else turns.push({ speaker, timestamp: line.timestamp, lines: [entry] });
  }
  return turns;
}

// The whole transcript as plain text, for the Copy button:
// "Name [00:03:18]" on one line, what they said on the next.
function transcriptText(turns) {
  return turns
    .map((turn) => `${turn.speaker}${turn.timestamp ? ` [${turn.timestamp}]` : ""}\n${turn.lines.map((line) => line.text).join(" ")}`)
    .join("\n\n");
}

// The transcript as a Markdown file: what the call was and when, then who said what.
// null when there is nothing to save.
function transcriptFile(recording, turns) {
  if (turns.length === 0) return null;
  const title = recording.display_title || recording.title || recording.meeting_title || "Recording";
  const day = recording.recording_start_time ? new Date(recording.recording_start_time).toISOString().slice(0, 10) : "";
  // Characters Windows does not allow in file names are dropped.
  const safeTitle = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Recording";
  const speakers = [...new Set(turns.map((turn) => turn.speaker))].join(", ");
  const heading = [`# ${title}`, day && `**Date:** ${day}`, `**Speakers:** ${speakers}`].filter(Boolean).join("\n\n");
  const body = turns
    .map((turn) => `**${turn.speaker}**${turn.timestamp ? ` \`${turn.timestamp}\`` : ""}\n\n${turn.lines.map((line) => line.text).join(" ")}`)
    .join("\n\n");
  return {
    name: `${safeTitle}${day ? ` ${day}` : ""} transcript.md`,
    text: `${heading}\n\n---\n\n${body}\n`,
  };
}

function actionItemsText(items) {
  return items
    .map((item) => `- ${item.description}${item.assignee?.name ? ` (${item.assignee.name})` : ""}`)
    .join("\n");
}

// Shown until the transcript and summary arrive; the page reloads itself meanwhile.
function Pending({ what }) {
  return (
    <Box sx={{ py: 4, textAlign: "center" }}>
      <AutoRefresh />
      <CircularProgress size={26} sx={{ mb: 1.5 }} />
      <Typography sx={{ fontWeight: 600 }}>Fetching the {what} from Fathom</Typography>
      <Typography color="textSecondary" sx={{ fontSize: 14 }}>
        This recording was moved to the front of the queue. It usually appears within a minute.
      </Typography>
    </Box>
  );
}

function Empty({ children }) {
  return (
    <Typography color="textSecondary" sx={{ py: 3, textAlign: "center" }}>
      {children}
    </Typography>
  );
}

