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
import IconButton from "@mui/material/IconButton";
import { DataTable } from "./data-table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import LinkOffIcon from "@mui/icons-material/LinkOff";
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
      <DataTable minWidth={860} maxHeight="calc(100dvh - 120px)">
            <TableHead>
              <TableRow>
                <TableCell>Account</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Type</TableCell>
                <TableCell align="right">Recordings</TableCell>
                <TableCell>Last synced</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {connections.map((connection) => {
                const status = STATUS[connection.status] ?? STATUS.error;
                const displayName = connection.email ?? connection.label ?? "Fathom account";
                const problem =
                  connection.status === "active"
                    ? ""
                    : connection.status === "expired"
                      ? "Fathom no longer accepts this connection. Connect this account again to keep it syncing."
                      : (connection.lastError ?? "The last sync failed. It will be tried again automatically.");
                return (
                  <TableRow key={connection.id} hover>
                    <TableCell sx={{ maxWidth: 380 }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
                        <Avatar
                          aria-hidden="true"
                          sx={{ width: 36, height: 36, fontSize: 13, fontWeight: 700, color: "#fff", bgcolor: `hsl(${hueOf(displayName)} 42% 40%)` }}
                        >
                          {initialsOf(connection.name ?? displayName)}
                        </Avatar>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography noWrap title={displayName} sx={{ fontWeight: 600, fontSize: 14 }}>
                            {displayName}
                          </Typography>
                          <Typography noWrap color="textSecondary" sx={{ fontSize: 13 }}>
                            {connection.email
                              ? // The label often repeats the name; show each only once.
                                [...new Set([connection.name, connection.label].filter(Boolean))].join(" · ")
                              : "Email not known yet (shown after the first sync)"}
                          </Typography>
                        </Box>
                      </Box>
                    </TableCell>
                    <TableCell sx={{ maxWidth: 260 }}>
                      <Chip size="small" variant="outlined" color={status.color} label={status.label} />
                      {problem && (
                        <Tooltip title={problem}>
                          <Typography noWrap sx={{ fontSize: 12.5, mt: 0.5, color: `${status.color}.main` }}>
                            {problem}
                          </Typography>
                        </Tooltip>
                      )}
                    </TableCell>
                    <TableCell>
                      <Chip size="small" variant="outlined" label={connection.authType === "oauth" ? "OAuth" : "API key"} />
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600, fontSize: 14 }}>
                      {connection.recordingCount.toLocaleString("en")}
                    </TableCell>
                    <TableCell sx={{ color: "text.secondary", fontSize: 14, whiteSpace: "nowrap" }}>
                      {connection.lastSyncedAt ? <DateTime value={connection.lastSyncedAt} /> : "Not yet"}
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      <Tooltip title="Sync history">
                        <IconButton size="small" aria-label={`Sync history of ${displayName}`} onClick={() => setHistoryOf(connection)}>
                          <HistoryIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      {connection.managedInEnv ? (
                        <Typography component="span" color="textSecondary" sx={{ fontSize: 13, ml: 1 }}>
                          Set in .env
                        </Typography>
                      ) : (
                        <Tooltip title="Disconnect">
                          <IconButton size="small" color="error" aria-label={`Disconnect ${displayName}`} onClick={() => setTarget(connection)}>
                            <LinkOffIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
      </DataTable>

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
