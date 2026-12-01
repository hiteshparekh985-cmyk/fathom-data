"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import LinearProgress from "@mui/material/LinearProgress";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import SyncIcon from "@mui/icons-material/Sync";
import { getSyncStatus, startSync } from "@/app/actions/recordings";

const POLL_MS = 5000;
// Fathom's limit for transcript and summary requests, per connected account.
const CONTENT_PER_MINUTE = 5;

// Starts a Fathom sync on the backend and shows its progress until it ends.
export function SyncButton({ initialStatus }) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus ?? {});
  const [starting, startTransition] = useTransition();
  const running = Boolean(status.running);
  // Second half of a sync: the recordings are already listed and usable while
  // their transcripts and summaries arrive. Fathom allows only about five
  // recordings a minute per account for this, so it is shown as background work.
  const fetchingContent = running && status.phase === "content";
  const contentLeft = Math.max(0, (status.contentTotal ?? 0) - (status.contentDone ?? 0));
  const minutesLeft = Math.max(1, Math.ceil(contentLeft / CONTENT_PER_MINUTE));

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(async () => {
      const next = await getSyncStatus();
      setStatus(next);
      // Reload the list once, when the sync ends.
      if (!next.running) router.refresh();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [running, router]);

  // Nothing new came in: everything in Fathom was already here.
  const upToDate = !running && !status.failed && !status.unavailable && Boolean(status.finishedAt) && !status.added;
  const added = status.added ?? 0;

  let message = "";
  if (status.unavailable) message = "Could not reach the backend.";
  else if (running && !fetchingContent) {
    message = `Syncing${status.currentAccount ? ` ${status.currentAccount}` : ""}… ${status.synced} recordings so far`;
  } else if (status.failed) {
    const accounts = status.failedAccounts?.join(", ");
    message = `Could not sync: ${accounts || "an account"}.`;
  } else if (upToDate) message = "Already synced · no new meetings";
  else if (status.finishedAt) message = added === 1 ? "1 new meeting synced" : `${added} new meetings synced`;

  return (
    // The button, with what the last sync did written under it.
    <Stack spacing={0.75} sx={{ alignItems: { xs: "flex-start", sm: "flex-end" }, minWidth: 0 }}>
      <Button
        variant="contained"
        startIcon={<SyncIcon />}
        loading={starting || (running && !fetchingContent)}
        disabled={fetchingContent}
        loadingPosition="start"
        onClick={() => startTransition(async () => setStatus(await startSync()))}
        sx={{ flexShrink: 0 }}
      >
        Sync from Fathom
      </Button>
      {fetchingContent && (
        <Box role="status" sx={{ minWidth: 0, width: 250 }}>
          <Typography noWrap sx={{ fontSize: 13, fontWeight: 600 }}>
            Transcripts: {status.contentDone} of {status.contentTotal}
          </Typography>
          <LinearProgress
            variant="determinate"
            value={status.contentTotal ? (status.contentDone / status.contentTotal) * 100 : 0}
            sx={{ my: 0.5, height: 5, borderRadius: 3 }}
          />
          <Typography noWrap color="textSecondary" sx={{ fontSize: 12 }}>
            About {minutesLeft} min left · runs in the background
          </Typography>
        </Box>
      )}
      {message && (
        <Typography
          role="status"
          color={status.failed || status.unavailable ? "error" : "textSecondary"}
          sx={{ fontSize: 13, display: "flex", alignItems: "center", gap: 0.5, maxWidth: "100%", overflowWrap: "anywhere" }}
        >
          {!running && !status.failed && !status.unavailable && (
            <CheckCircleRoundedIcon aria-hidden="true" sx={{ fontSize: 16, color: "success.main", flexShrink: 0 }} />
          )}
          {message}
        </Typography>
      )}
    </Stack>
  );
}
