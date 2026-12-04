"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import NextLink from "next/link";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import LinearProgress from "@mui/material/LinearProgress";
import Paper from "@mui/material/Paper";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { loadActivity } from "@/app/actions/activity";
import { DateTime } from "./date-time";

// The activity log as a table that loads the next batch by itself when the
// reader scrolls near its end, with a loading bar under the last row.
// initial: the first batch the page already loaded ({ items, total, pageSize }).
// query: the filters as a query string, so each next batch uses the same ones.
// The page gives this a new `key` when the filters change, which starts over.
export function ActivityTable({ initial, query }) {
  const [items, setItems] = useState(initial.items);
  const [total, setTotal] = useState(initial.total);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const box = useRef(null);
  const end = useRef(null);
  const done = items.length >= total;

  const loadMore = useCallback(async () => {
    if (loading || done || error) return;
    setLoading(true);
    const next = await loadActivity(query, page + 1);
    setLoading(false);
    if (next.error) {
      setError(next.error);
      return;
    }
    // New events may have arrived since the first batch and shifted the pages;
    // skipping rows already shown keeps them from appearing twice.
    setItems((shown) => {
      const seen = new Set(shown.map((row) => row.id));
      return [...shown, ...next.items.filter((row) => !seen.has(row.id))];
    });
    setTotal(next.total);
    setPage(page + 1);
  }, [loading, done, error, query, page]);

  // Starts loading a little before the end is actually reached, so scrolling
  // rarely has to wait.
  useEffect(() => {
    if (!end.current || done) return;
    const watcher = new IntersectionObserver((entries) => entries[0].isIntersecting && loadMore(), {
      root: box.current,
      rootMargin: "0px 0px 300px 0px",
    });
    watcher.observe(end.current);
    return () => watcher.disconnect();
  }, [loadMore, done]);

  return (
    <Paper variant="outlined" sx={{ borderRadius: 1.5, overflow: "hidden" }}>
      {/* Scrolls inside the box so the header row can stay in view. */}
      <TableContainer ref={box} sx={{ maxHeight: "calc(100dvh - 150px)" }}>
        <Table
          stickyHeader
          sx={{
            tableLayout: "fixed",
            minWidth: 900,
            "& th, & td": { px: 2.5, py: 1.75, fontSize: 14, verticalAlign: "top", overflowWrap: "anywhere" },
            "& th": { bgcolor: "background.paper", fontWeight: 600, color: "text.secondary", fontSize: 13 },
          }}
        >
          <colgroup>
            <col style={{ width: 190 }} />
            <col style={{ width: "20%" }} />
            <col style={{ width: "18%" }} />
            <col style={{ width: "20%" }} />
            <col />
          </colgroup>
          <TableHead>
            <TableRow>
              <TableCell>Date & Time</TableCell>
              <TableCell>User</TableCell>
              <TableCell>Action</TableCell>
              <TableCell>Target</TableCell>
              <TableCell>Details</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {items.map((row) => (
              <TableRow key={row.id} hover>
                <TableCell sx={{ whiteSpace: "nowrap", color: "text.secondary" }}>
                  <DateTime value={row.at} />
                </TableCell>
                <TableCell>
                  {row.actor_email ?? (
                    <Box component="span" sx={{ color: "text.secondary" }}>
                      {NO_LOGIN.includes(row.action) ? "Not logged in" : "System"}
                    </Box>
                  )}
                </TableCell>
                <TableCell sx={{ fontWeight: 500, color: row.action.endsWith("failed") || row.action === "server.error" ? "error.main" : undefined }}>
                  {ACTIONS[row.action] ?? row.action}
                </TableCell>
                <TableCell>
                  <Item row={row} />
                </TableCell>
                <TableCell sx={{ color: "text.secondary" }}>{describe(row) || "-"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        {/* The end of the list: reaching it loads the next batch. */}
        <Box ref={end} sx={{ px: 2.5, py: 2, textAlign: "center" }}>
          {loading && <LinearProgress sx={{ borderRadius: 1 }} aria-label="Loading more activity" />}
          {error && (
            <Typography color="error" sx={{ fontSize: 14 }}>
              {error}{" "}
              <Button size="small" onClick={() => setError("")}>
                Try again
              </Button>
            </Typography>
          )}
          {done && !loading && (
            <Typography color="textSecondary" sx={{ fontSize: 13 }}>
              That&apos;s everything ({total.toLocaleString("en")} {total === 1 ? "event" : "events"})
            </Typography>
          )}
        </Box>
      </TableContainer>
    </Paper>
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
  "project.members_changed": "Changed project members",
  "project.change_requested": "Requested a project change",
  "project.change_approved": "Approved a project change",
  "project.change_rejected": "Rejected a project change",
  "recording.project_set": "Changed a recording's project",
  "recording.thumbnail_saved": "Saved a recording's cover image",
  "user.created": "Added a user",
  "user.updated": "Edited a user",
  "user.deleted": "Deleted a user",
  "user.password_reset": "Reset a user's password",
  "sync.started": "Started a sync",
  "sync.finished": "Sync finished",
  "sync.failed": "Sync failed",
  "server.error": "Server error",
};

// The thing the action was about, linked when it still has a page.
function Item({ row }) {
  if (row.target_type === "recording" && row.target_id) {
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
    case "project.members_changed":
      return [d.added?.length && `Added: ${list(d.added)}`, d.removed?.length && `Removed: ${list(d.removed)}`]
        .filter(Boolean)
        .join(". ");
    case "project.change_requested":
      return [d.new_project && "New project", d.rename_to && `Rename to "${d.rename_to}"`, d.clients?.length && `Clients: ${list(d.clients)}`]
        .filter(Boolean)
        .join(". ");
    case "project.change_approved":
      return [d.new_project && "New project", d.requested_by && `Requested by ${d.requested_by}`, d.clients?.length && `Clients: ${list(d.clients)}`]
        .filter(Boolean)
        .join(". ");
    case "project.change_rejected":
      return d.requested_by ? `Requested by ${d.requested_by}` : "";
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
