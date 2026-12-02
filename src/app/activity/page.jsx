import { Suspense } from "react";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Skeleton from "@mui/material/Skeleton";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import NextLink from "next/link";
import { ActivityFilters } from "@/components/activity-filters";
import { AppShell } from "@/components/app-shell";
import { DateTime } from "@/components/date-time";
import { Pager } from "@/components/pager";
import { api, isApiError, isNetworkError } from "@/lib/api";

export const metadata = { title: "Activity" };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export default function ActivityPage({ searchParams }) {
  return (
    <AppShell active="activity" maxWidth={false}>
      <Suspense fallback={<ActivitySkeleton />}>
        <Activity searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}

// Reads the filters from the URL, dropping anything that is not a valid value.
function readFilters(params) {
  const text = (name) => (typeof params[name] === "string" ? params[name] : "");
  const tz = Number.parseInt(text("tz"), 10);
  return {
    actor: text("actor") === "system" || /^[^\s@]+@[^\s@]+$/.test(text("actor")) ? text("actor") : "",
    action: /^[a-z_]+(\.[a-z_]+)?$/.test(text("action")) ? text("action") : "",
    from: DAY.test(text("from")) ? text("from") : "",
    to: DAY.test(text("to")) ? text("to") : "",
    tz: Number.isInteger(tz) && Math.abs(tz) <= 840 ? tz : 0,
    page: Math.max(1, Number.parseInt(text("page"), 10) || 1),
  };
}

// Start of a calendar day in the visitor's timezone, as a UTC instant.
function dayStart(value, tzMinutes, addDays = 0) {
  const [year, month, date] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + addDays) - tzMinutes * 60000).toISOString();
}

// Query string for the page links: the filters as they are in the URL.
function toQuery(filters) {
  const query = new URLSearchParams();
  for (const name of ["actor", "action", "from", "to"]) if (filters[name]) query.set(name, filters[name]);
  if (filters.tz) query.set("tz", String(filters.tz));
  return query.toString();
}

async function Activity({ searchParams }) {
  const filters = readFilters(await searchParams);
  const query = new URLSearchParams({ page: String(filters.page) });
  if (filters.actor) query.set("actor", filters.actor);
  if (filters.action) query.set("action", filters.action);
  if (filters.from) query.set("from", dayStart(filters.from, filters.tz));
  if (filters.to) query.set("to", dayStart(filters.to, filters.tz, 1));

  let data;
  try {
    data = await api(`/api/activity?${query}`);
  } catch (error) {
    if (isApiError(error) && error.code === "migration_required") {
      return (
        <Alert severity="warning">
          <AlertTitle>Database update needed</AlertTitle>
          Open the Supabase SQL Editor, paste the contents of{" "}
          <code>backend/supabase/migrations/20261202000000_activity_log.sql</code>, run it, then reload this page.
        </Alert>
      );
    }
    if (isApiError(error) && error.status === 403) {
      return <Alert severity="warning">Your account does not have access to the activity log.</Alert>;
    }
    if (isApiError(error) || isNetworkError(error)) {
      return <Alert severity="error">Could not load the activity. Make sure the backend is running.</Alert>;
    }
    throw error;
  }

  const pageCount = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <>
      <Box sx={{ mb: 3 }}>
        <Typography variant="h4" component="h1">
          Activity
        </Typography>
        <Typography color="textSecondary">
          {data.total.toLocaleString("en")} {data.total === 1 ? "event" : "events"}, newest first
        </Typography>
      </Box>

      <ActivityFilters actors={data.actors} values={filters} />

      {data.items.length === 0 ? (
        <Paper variant="outlined" sx={{ px: 3, py: 8, textAlign: "center", borderRadius: 1.5 }}>
          <Typography sx={{ fontWeight: 600 }}>No activity found</Typography>
        </Paper>
      ) : (
        <Paper variant="outlined" sx={{ borderRadius: 1.5, overflow: "hidden" }}>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ whiteSpace: "nowrap" }}>Date & Time</TableCell>
                <TableCell>User</TableCell>
                <TableCell>Action</TableCell>
                <TableCell>Target</TableCell>
                <TableCell>Details</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.items.map((row) => (
                <TableRow key={row.id} hover>
                  <TableCell sx={{ whiteSpace: "nowrap", color: "text.secondary" }}>
                    <DateTime value={row.at} />
                  </TableCell>
                  <TableCell>{row.actor_email ?? <Box component="span" sx={{ color: "text.secondary" }}>{NO_LOGIN.includes(row.action) ? "Not logged in" : "System"}</Box>}</TableCell>
                  <TableCell sx={{ fontWeight: 500, color: row.action.endsWith("failed") || row.action === "server.error" ? "error.main" : undefined }}>
                    {ACTIONS[row.action] ?? row.action}
                  </TableCell>
                  <TableCell>
                    <Item row={row} />
                  </TableCell>
                  <TableCell sx={{ color: "text.secondary", maxWidth: 420, wordBreak: "break-word" }}>{describe(row) || "-"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
        </Paper>
      )}

      {pageCount > 1 && (
        <Pager
          page={Math.min(filters.page, pageCount)}
          pageCount={pageCount}
          total={data.total}
          pageSize={data.pageSize}
          basePath="/activity"
          query={toQuery(filters)}
        />
      )}
    </>
  );
}

// Done by someone without a login, so there is no user to show.
const NO_LOGIN = ["auth.login_failed", "invite.used"];

const ACTIONS = {
  "auth.login": "Logged in",
  "auth.logout": "Logged out",
  "auth.signup": "Signed up",
  "auth.password_changed": "Changed password",
  "auth.login_failed": "Failed login",
  "connection.connected": "Connected a Fathom account",
  "connection.reconnected": "Reconnected a Fathom account",
  "connection.removed": "Removed a Fathom account",
  "invite.created": "Created an invite link",
  "invite.used": "Invite link used",
  "project.created": "Created a project",
  "project.updated": "Edited a project",
  "project.deleted": "Deleted a project",
  "project.imported": "Imported projects",
  "recording.project_set": "Changed a recording's project",
  "recording.thumbnail_saved": "Saved a recording's cover image",
  "sync.started": "Started a sync",
  "sync.finished": "Sync finished",
  "sync.failed": "Sync failed",
  "server.error": "Server error",
};

// The thing the action was about, linked when it still has a page.
function Item({ row }) {
  if (row.target_type === "recording" && row.target_id) {
    // A plain Next.js link: a server page can not hand NextLink to MUI's Link.
    return (
      <NextLink href={`/recordings/${row.target_id}`} style={{ color: "inherit", textDecoration: "underline" }}>
        {row.target_label || `Recording ${row.target_id}`}
      </NextLink>
    );
  }
  return row.target_label || "-";
}

const list = (names) => (names?.length ? names.join(", ") : "");

// One line about the extra facts of an action.
function describe({ action, details: d = {} }) {
  switch (action) {
    case "auth.login_failed":
      return "Email as typed, not verified";
    case "project.created":
    case "project.deleted":
      return d.clients?.length ? `Clients: ${list(d.clients)}` : "";
    case "project.updated":
      return [
        d.renamed_from && `Renamed from "${d.renamed_from}"`,
        d.clients_added?.length && `Clients added: ${list(d.clients_added)}`,
        d.clients_removed?.length && `Clients removed: ${list(d.clients_removed)}`,
      ]
        .filter(Boolean)
        .join(". ");
    case "project.imported":
      return d.result
        ? `${d.result.projectsAdded} projects added, ${d.result.projectsUpdated} updated, ${d.result.clientsAdded} clients added`
        : "";
    case "recording.project_set":
      return d.project_id ? `Project: ${d.project ?? "(deleted project)"}` : "Project removed";
    case "sync.finished":
      return `${d.new ?? 0} new of ${d.checked ?? 0} checked, ${d.content ?? 0} transcripts and summaries fetched`;
    case "sync.failed":
      return d.error ?? "";
    case "server.error":
      return `${d.method ?? ""} ${d.path ?? ""}`;
    default:
      return "";
  }
}

function ActivitySkeleton() {
  return (
    <>
      <Skeleton variant="text" width={180} height={48} />
      <Skeleton variant="text" width={300} sx={{ mb: 3 }} />
      <Skeleton variant="rounded" height={74} sx={{ mb: 4, borderRadius: 1.5 }} />
      <Skeleton variant="rounded" height={420} />
    </>
  );
}
