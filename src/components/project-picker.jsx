"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { setRecordingProject } from "@/app/actions/projects";

const STATUS_TEXT = {
  auto: "Matched automatically: a client spoke or was invited.",
  unsure: "Matched automatically, unsure: a client was only mentioned.",
  review: "Two projects matched equally. Choose one.",
  manual: "Set by hand. Automatic matching will not change it.",
  unassigned: "No client of any project was found.",
};

// The recording's project, with a drop-down to set it by hand. "Automatic"
// hands it back to matching (it can take a moment to be matched again).
export function ProjectPicker({ recordingId, projectId, status, clients, projects }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const manual = status === "manual";

  const choose = (value) =>
    startTransition(async () => {
      setError("");
      const outcome = await setRecordingProject(recordingId, value || null);
      if (outcome.error) setError(outcome.error);
      else router.refresh();
    });

  return (
    <>
      <TextField
        select
        size="small"
        fullWidth
        disabled={pending}
        value={manual ? projectId : ""}
        onChange={(event) => choose(event.target.value)}
        slotProps={{ select: { displayEmpty: true }, htmlInput: { "aria-label": "Project" } }}
        sx={{ mt: 0.75 }}
      >
        <MenuItem value="">
          {!manual && projectId ? `Automatic (${projects.find((p) => p.id === projectId)?.name ?? "project"})` : "Automatic"}
        </MenuItem>
        {projects.map((project) => (
          <MenuItem key={project.id} value={project.id}>
            {project.name}
          </MenuItem>
        ))}
      </TextField>
      <Typography color="textSecondary" sx={{ fontSize: 12.5, mt: 0.75 }}>
        {pending ? "Saving..." : STATUS_TEXT[status] ?? ""}
      </Typography>
      {clients.length > 0 && (
        <Typography sx={{ fontSize: 13, mt: 0.5 }}>Clients found: {clients.join(", ")}</Typography>
      )}
      {error && (
        <Typography color="error" sx={{ fontSize: 13, mt: 0.5 }}>
          {error}
        </Typography>
      )}
    </>
  );
}
