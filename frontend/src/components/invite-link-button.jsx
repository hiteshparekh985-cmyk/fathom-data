"use client";

import { useState, useTransition } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import TextField from "@mui/material/TextField";
import LinkIcon from "@mui/icons-material/Link";
import { createInviteLink } from "@/app/actions/connections";
import { DateTime } from "./date-time";

// Creates a link to send to the owner of another Fathom account. They open it,
// approve access in Fathom, and their account is connected. No app login needed.
export function InviteLinkButton({ disabled }) {
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  const create = () =>
    startTransition(async () => {
      setCopied(false);
      setResult(await createInviteLink());
    });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <Button variant="outlined" startIcon={<LinkIcon />} onClick={create} loading={pending} disabled={disabled}>
        Create invite link
      </Button>

      <Dialog open={Boolean(result)} onClose={() => setResult(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Invite link</DialogTitle>
        <DialogContent>
          {result?.error ? (
            <Alert severity="error">{result.error}</Alert>
          ) : (
            result && (
              <>
                <DialogContentText sx={{ mb: 2 }}>
                  Send this link to the owner of the Fathom account. They open it, approve access in Fathom, and their
                  recordings start syncing. They do not need a login for this app.
                </DialogContentText>
                <TextField
                  label="Link"
                  value={result.url}
                  fullWidth
                  multiline
                  maxRows={4}
                  onFocus={(event) => event.target.select()}
                  slotProps={{ htmlInput: { readOnly: true } }}
                />
                <DialogContentText sx={{ mt: 2, fontSize: 14 }}>
                  Works once, until <DateTime value={result.expiresAt} />. Anyone who has the link can connect a Fathom
                  account, so send it only to the person it is for.
                </DialogContentText>
              </>
            )
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setResult(null)}>Close</Button>
          {result?.url && (
            <Button variant="contained" onClick={copy}>
              {copied ? "Copied" : "Copy link"}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </>
  );
}
