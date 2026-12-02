"use client";

import { useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import Typography from "@mui/material/Typography";
import { getSyncHistory } from "@/app/actions/connections";
import { DateTime } from "./date-time";

const plural = (count, word) => `${count.toLocaleString("en")} ${word}${count === 1 ? "" : "s"}`;

// What one sync brought in, in words.
function describe(run) {
  const parts = [];
  if (run.recordingsNew > 0) parts.push(plural(run.recordingsNew, "new recording"));
  if (run.contentFetched > 0) parts.push(plural(run.contentFetched, "transcript") + " fetched");
  if (parts.length === 0) parts.push("Nothing new");
  return parts.join(" · ");
}

// Recent syncs of one Fathom account: when, how much came in, what went wrong.
// `connection` is the account to show, or null while the dialog is closed.
export function SyncHistoryDialog({ connection, onClose }) {
  // { id, items?, error?, migration? } for the account it was loaded for.
  const [result, setResult] = useState(null);
  const id = connection?.id;

  useEffect(() => {
    if (!id) return;
    let current = true;
    getSyncHistory(id).then((loaded) => {
      if (current) setResult({ id, ...loaded });
    });
    return () => {
      current = false;
    };
  }, [id]);

  const loaded = result?.id === id ? result : null;

  return (
    <Dialog open={Boolean(connection)} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ pb: 0.5 }}>Sync history</DialogTitle>
      <DialogContent>
        <Typography color="textSecondary" sx={{ fontSize: 14, mb: 2, overflowWrap: "anywhere" }}>
          {connection?.email ?? connection?.label ?? "Fathom account"}
        </Typography>

        {!loaded && (
          <Box sx={{ py: 4, textAlign: "center" }}>
            <CircularProgress size={26} />
          </Box>
        )}
        {loaded?.error && <Alert severity="error">{loaded.error}</Alert>}
        {loaded?.migration && (
          <Alert severity="info">
            Sync history is not set up yet. Run <strong>backend/supabase/sync_history.sql</strong> once in the Supabase
            SQL Editor; syncs from then on are listed here.
          </Alert>
        )}
        {loaded?.items?.length === 0 && (
          <Typography color="textSecondary" sx={{ py: 3, textAlign: "center" }}>
            Nothing to show yet. Syncs that bring in something new, and syncs that fail, are listed here.
          </Typography>
        )}
        {loaded?.items?.map((run, index) => (
          <Box key={run.startedAt}>
            {index > 0 && <Divider />}
            <Box sx={{ display: "flex", alignItems: "flex-start", gap: 2, py: 1.5 }}>
              <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                <Typography sx={{ fontSize: 14, fontWeight: 600 }}>
                  <DateTime value={run.startedAt} />
                </Typography>
                <Typography color="textSecondary" sx={{ fontSize: 13 }}>
                  {describe(run)}
                </Typography>
                {run.error && (
                  <Typography color="error" sx={{ fontSize: 13, mt: 0.5, overflowWrap: "anywhere" }}>
                    {run.error}
                  </Typography>
                )}
              </Box>
              <Chip
                size="small"
                variant="outlined"
                color={run.status === "ok" ? "success" : "error"}
                label={run.status === "ok" ? "Completed" : "Failed"}
              />
            </Box>
          </Box>
        ))}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
