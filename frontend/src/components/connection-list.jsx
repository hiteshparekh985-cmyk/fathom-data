"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { disconnectFathom } from "@/app/actions/connections";
import Avatar from "@mui/material/Avatar";
import { hueOf, initialsOf } from "@/lib/people";
import HistoryIcon from "@mui/icons-material/History";
import { DateTime } from "./date-time";
import { SyncHistoryDialog } from "./sync-history-dialog";

const STATUS = {
  active: { label: "Connected", color: "success" },
  expired: { label: "Reconnect needed", color: "warning" },
  error: { label: "Last sync failed", color: "error" },
};

export function ConnectionList({ connections }) {
  const router = useRouter();
  const [target, setTarget] = useState(null);
  const [historyOf, setHistoryOf] = useState(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const close = () => {
    if (pending) return;
    setTarget(null);
    setError("");
  };

  const disconnect = () =>
    startTransition(async () => {
      const result = await disconnectFathom(target.id);
      if (result.error) {
        setError(result.error);
        return;
      }
      setTarget(null);
      router.refresh();
    });

  return (
    <>
      <Box
        sx={{
          display: "grid",
          gap: 2.5,
          gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(3, 1fr)", xl: "repeat(4, 1fr)" },
        }}
      >
        {connections.map((connection) => {
          const status = STATUS[connection.status] ?? STATUS.error;
          const displayName = connection.email ?? connection.label ?? "Fathom account";
          return (
            <Paper
              key={connection.id}
              variant="outlined"
              sx={{ borderRadius: 1.5, display: "flex", flexDirection: "column", minWidth: 0 }}
            >
              <Box sx={{ p: 2.5, flexGrow: 1 }}>
                <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                  <Avatar
                    aria-hidden="true"
                    sx={{
                      width: 44,
                      height: 44,
                      fontSize: 15,
                      fontWeight: 700,
                      color: "#fff",
                      bgcolor: `hsl(${hueOf(displayName)} 42% 40%)`,
                    }}
                  >
                    {initialsOf(connection.name ?? displayName)}
                  </Avatar>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography noWrap title={displayName} sx={{ fontWeight: 600 }}>
                      {displayName}
                    </Typography>
                    <Typography noWrap color="textSecondary" sx={{ fontSize: 14 }}>
                      {connection.email
                        ? // The label often repeats the name; show each only once.
                          [...new Set([connection.name, connection.label].filter(Boolean))].join(" · ")
                        : "Email not known yet (shown after the first sync)"}
                    </Typography>
                  </Box>
                </Stack>

                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", mt: 2 }}>
                  <Chip size="small" variant="outlined" color={status.color} label={status.label} />
                  <Chip size="small" variant="outlined" label={connection.authType === "oauth" ? "OAuth" : "API key"} />
                </Stack>

                <Box sx={{ display: "grid", gridTemplateColumns: "auto 1fr", columnGap: 2, rowGap: 0.5, mt: 2, fontSize: 13 }}>
                  <Typography color="textSecondary" sx={{ fontSize: 13 }}>
                    Recordings
                  </Typography>
                  <Typography sx={{ fontSize: 13, fontWeight: 600, textAlign: "right" }}>
                    {connection.recordingCount.toLocaleString("en")}
                  </Typography>
                  <Typography color="textSecondary" sx={{ fontSize: 13 }}>
                    Last synced
                  </Typography>
                  <Typography sx={{ fontSize: 13, textAlign: "right" }}>
                    {connection.lastSyncedAt ? <DateTime value={connection.lastSyncedAt} /> : "Not yet"}
                  </Typography>
                </Box>
              </Box>

              {connection.status !== "active" && (
                <Alert severity={connection.status === "expired" ? "warning" : "error"} sx={{ mx: 2.5, mb: 2.5, fontSize: 13 }}>
                  {connection.status === "expired"
                    ? "Fathom no longer accepts this connection. Connect this account again to keep it syncing."
                    : (connection.lastError ?? "The last sync failed. It will be tried again automatically.")}
                </Alert>
              )}

              <Divider />
              <Box sx={{ px: 2.5, py: 1.5, minHeight: 60, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                <Button size="small" color="inherit" startIcon={<HistoryIcon />} onClick={() => setHistoryOf(connection)} sx={{ color: "text.secondary", ml: -0.75 }}>
                  Sync history
                </Button>
                {connection.managedInEnv ? (
                  <Typography color="textSecondary" sx={{ fontSize: 13 }}>
                    Set in backend .env
                  </Typography>
                ) : (
                  <Button color="error" variant="outlined" size="small" onClick={() => setTarget(connection)}>
                    Disconnect
                  </Button>
                )}
              </Box>
            </Paper>
          );
        })}
      </Box>

      <SyncHistoryDialog connection={historyOf} onClose={() => setHistoryOf(null)} />

      <Dialog open={Boolean(target)} onClose={close} maxWidth="xs" fullWidth>
        <DialogTitle>Disconnect this account?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {target?.email ?? target?.label ?? "This account"} will be disconnected and its recordings removed from this
            app. Nothing is deleted in Fathom, and other accounts are not affected. You can connect it again later.
          </DialogContentText>
          {error && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {error}
            </Alert>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button color="error" variant="contained" onClick={disconnect} loading={pending}>
            Disconnect
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
