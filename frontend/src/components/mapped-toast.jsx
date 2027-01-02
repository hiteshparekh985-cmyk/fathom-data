"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Snackbar from "@mui/material/Snackbar";
import Typography from "@mui/material/Typography";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import CloseIcon from "@mui/icons-material/Close";
import ErrorRoundedIcon from "@mui/icons-material/ErrorRounded";
import { setRecordingProject } from "@/app/actions/projects";
import { MAPPED, UNDONE } from "@/lib/events";

// "Mapped to Jai - Undo", after a client was chosen for a recording.
export function MappedToast() {
  const router = useRouter();
  const [mapped, setMapped] = useState(null); // { recordingId, name, previous } or { error }

  useEffect(() => {
    const show = (event) => setMapped(event.detail);
    window.addEventListener(MAPPED, show);
    return () => window.removeEventListener(MAPPED, show);
  }, []);

  // Back to the earlier hand choice, or to automatic matching.
  const undo = async () => {
    const { recordingId, previous } = mapped;
    setMapped(null);
    const outcome = await setRecordingProject(recordingId, previous?.projectId ?? null, previous?.clientId ?? null, previous?.noClient ?? false);
    if (outcome.error) {
      setMapped({ error: outcome.error });
      return;
    }
    window.dispatchEvent(new CustomEvent(UNDONE, { detail: { recordingId, previous } }));
    router.refresh();
  };

  return (
    <Snackbar
      open={Boolean(mapped)}
      autoHideDuration={8000}
      onClose={(_, reason) => reason !== "clickaway" && setMapped(null)}
      anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
    >
      {/* Frosted like the app's menus. */}
      <Paper
        role="status"
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1.25,
          pl: 1.75,
          pr: 1,
          py: 0.75,
          borderRadius: 999,
          border: 1,
          borderColor: "divider",
          bgcolor: "rgba(var(--mui-palette-background-paperChannel) / 0.8)",
          backgroundImage: "none",
          backdropFilter: "blur(28px) saturate(180%)",
          WebkitBackdropFilter: "blur(28px) saturate(180%)",
          boxShadow: "0 12px 32px rgba(0, 0, 0, 0.28)",
        }}
      >
        {mapped?.error ? (
          <ErrorRoundedIcon color="error" fontSize="small" />
        ) : (
          <CheckCircleRoundedIcon color="success" fontSize="small" />
        )}
        <Typography sx={{ fontSize: 14, fontWeight: 600, mr: 1 }}>
          {mapped?.error ?? (mapped?.name ? `Mapped to ${mapped.name}` : "Marked as no client")}
        </Typography>
        {mapped && !mapped.error && (
          <Button size="small" onClick={undo} sx={{ bgcolor: "rgba(var(--mui-palette-primary-mainChannel) / 0.14)" }}>
            Undo
          </Button>
        )}
        <IconButton size="small" aria-label="Close" onClick={() => setMapped(null)}>
          <CloseIcon sx={{ fontSize: 16 }} />
        </IconButton>
      </Paper>
    </Snackbar>
  );
}
