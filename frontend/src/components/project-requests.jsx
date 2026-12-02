"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import CloseIcon from "@mui/icons-material/Close";
import PendingActionsOutlinedIcon from "@mui/icons-material/PendingActionsOutlined";
import { decideProjectChange } from "@/app/actions/projects";
import { DateTime } from "./date-time";

// Project changes requested by managers (the backend's project_changes), as a
// "Requests (n)" button in the page header that opens a list. Kept out of the
// page itself so the projects always start right under the header, however
// many requests there are.
//  - Admins see the requests waiting for them, with what would change, and
//    approve or reject each one. Nothing changes before they approve,
//    because client names decide which recordings go to which project.
//  - Managers see their own requests and what happened to them.
// requests: from GET /api/projects. projects: the projects this user can see
// (for admins all of them, to show the "before" side).

const key = (name) => name.trim().toLowerCase();

// What a request would change compared with the project as it is now.
function changesOf(request, current) {
  if (!current) return { rename: null, added: request.clients, removed: [], respelled: [] };
  const now = new Map(current.clients.map((client) => [key(client.name), client]));
  const next = new Map(request.clients.map((client) => [key(client.name), client]));
  const sameAliases = (a, b) => [...a].map(key).sort().join("|") === [...b].map(key).sort().join("|");
  return {
    rename: current.name !== request.name ? current.name : null,
    added: request.clients.filter((client) => !now.has(key(client.name))),
    removed: current.clients.filter((client) => !next.has(key(client.name))),
    respelled: request.clients.filter((client) => now.has(key(client.name)) && !sameAliases(now.get(key(client.name)).aliases, client.aliases)),
  };
}

// The changes as short lines of text, e.g. "Clients added: Oscar, Varsha".
function changeLines(change) {
  const lines = [];
  if (change.rename) lines.push(`Renamed from ${change.rename}`);
  if (change.added.length > 0) lines.push(`Clients added: ${change.added.map((c) => c.name).join(", ")}`);
  if (change.removed.length > 0) lines.push(`Clients removed: ${change.removed.map((c) => c.name).join(", ")}`);
  for (const client of change.respelled) {
    lines.push(`Other spellings of ${client.name}: ${client.aliases.length > 0 ? client.aliases.join(", ") : "none"}`);
  }
  return lines.length > 0 ? lines : ["No changes to the name or clients"];
}

const STATUS = {
  pending: { label: "Waiting", color: "warning" },
  approved: { label: "Approved", color: "success" },
  rejected: { label: "Rejected", color: "error" },
};

export function ProjectRequests({ requests, projects, isAdmin, disabled }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState(null); // { severity, text }
  if (requests.length === 0 && !open) return null;

  const waiting = requests.filter((request) => request.status === "pending").length;

  const decide = (request, decision) =>
    startTransition(async () => {
      const outcome = await decideProjectChange(request.id, decision);
      setMessage(
        outcome.error
          ? { severity: "error", text: outcome.error }
          : {
              severity: "success",
              text: decision === "approve" ? `Approved: ${request.name}. Recordings are being matched again.` : `Rejected: ${request.name}.`,
            },
      );
      router.refresh();
    });

  const close = () => {
    if (pending) return;
    setOpen(false);
    setMessage(null);
  };

  return (
    <>
      {/* Orange while something waits for an admin, so it gets noticed. */}
      <Button
        variant="outlined"
        color={isAdmin && waiting > 0 ? "warning" : "inherit"}
        startIcon={<PendingActionsOutlinedIcon />}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        Requests ({isAdmin ? waiting : requests.length})
      </Button>

      <Dialog open={open} onClose={(_event, reason) => reason !== "backdropClick" && close()} fullWidth maxWidth="sm" scroll="paper">
        <DialogTitle component="div" sx={{ display: "flex", alignItems: "center", gap: 1.5, pr: 1.5 }}>
          <Box sx={{ flex: 1 }}>
            <Typography component="h2" sx={{ fontWeight: 600, fontSize: 18 }}>
              {isAdmin ? "Waiting for approval" : "Your requests"}
            </Typography>
            <Typography color="textSecondary" sx={{ fontSize: 13.5 }}>
              {isAdmin
                ? "Changes asked for by managers. Nothing changes until you approve it."
                : "An admin checks every new project and change before it is used."}
            </Typography>
          </Box>
          <IconButton aria-label="Close" onClick={close} disabled={pending} sx={{ alignSelf: "flex-start" }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <DialogContent dividers sx={{ p: 0 }}>
          {message && (
            <Alert severity={message.severity} onClose={() => setMessage(null)} sx={{ m: 2, mb: 0 }}>
              {message.text}
            </Alert>
          )}
          {requests.length === 0 ? (
            <Typography color="textSecondary" sx={{ py: 6, textAlign: "center" }}>
              Nothing is waiting.
            </Typography>
          ) : (
            requests.map((request, index) => {
              const current = request.project_id ? projects.find((project) => project.id === request.project_id) : null;
              const status = STATUS[request.status] ?? STATUS.pending;
              return (
                <Box key={request.id}>
                  {index > 0 && <Divider />}
                  <Stack direction="row" spacing={2} sx={{ px: 3, py: 2, alignItems: "flex-start" }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 0.5 }}>
                        <Typography noWrap title={request.name} sx={{ fontWeight: 600, maxWidth: "100%" }}>
                          {request.name}
                        </Typography>
                        <Chip size="small" variant="outlined" label={request.project_id ? "Edit" : "New project"} />
                        {!isAdmin && <Chip size="small" color={status.color} label={status.label} />}
                      </Stack>
                      <Typography color="textSecondary" sx={{ fontSize: 12.5, mt: 0.25 }}>
                        {isAdmin && `${request.requested_by_email ?? "A manager"} · `}
                        <DateTime value={request.requested_at} />
                      </Typography>
                      {/* What would change, so the admin can judge which recordings it may move. */}
                      {changeLines(changesOf(request, current)).map((line) => (
                        <Typography key={line} sx={{ fontSize: 13.5, mt: 0.5, overflowWrap: "anywhere" }}>
                          {line}
                        </Typography>
                      ))}
                    </Box>
                    {isAdmin && (
                      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ flexShrink: 0 }}>
                        <Button color="error" variant="outlined" size="small" disabled={pending} onClick={() => decide(request, "reject")}>
                          Reject
                        </Button>
                        <Button variant="contained" size="small" disabled={pending} onClick={() => decide(request, "approve")}>
                          Approve
                        </Button>
                      </Stack>
                    )}
                  </Stack>
                </Box>
              );
            })
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
