"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Chip from "@mui/material/Chip";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { setRecordingProject } from "@/app/actions/projects";

const STATUS_TEXT = {
  auto: "Matched automatically: a client was on this call.",
  unsure: "Matched automatically, but not certain: a client was only mentioned.",
  review: "More than one project fits this call. Please choose.",
  manual: "Selected by you. It will not change automatically.",
  unassigned: "No client was found on this call.",
};

const key = (name) => name.trim().toLowerCase();

// The recording's client, with a drop-down to set it by hand. A client that
// exists in several projects (same name) asks which project. "Automatic"
// hands the recording back to matching (it can take a moment to be matched again).
export function ProjectPicker({ recordingId, projectId, status, clientIds, projects }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const manual = status === "manual";

  // One entry per client name, with every project it is in.
  const byName = new Map();
  for (const project of projects) {
    for (const client of project.clients) {
      const entry = byName.get(key(client.name)) ?? { name: client.name, projects: [], ids: [] };
      entry.projects.push(project);
      entry.ids.push(client.id);
      byName.set(key(client.name), entry);
    }
  }
  const options = [...byName.entries()].sort(([, a], [, b]) => a.name.localeCompare(b.name));
  const found = options.filter(([, entry]) => entry.ids.some((id) => clientIds.includes(id)));

  // The client shown as chosen: for a hand-set project, the found client that is in it.
  const [picked, setPicked] = useState(() =>
    manual ? (found.find(([, entry]) => entry.projects.some((p) => p.id === projectId))?.[0] ?? "") : "",
  );
  const entry = picked ? byName.get(picked) : null;
  // A client in several projects: the first project (by name) is saved, and
  // the project drop-down below can change it. Access follows the client.
  const several = Boolean(entry) && entry.projects.length > 1;
  const statusText = several
    ? `${entry.name} is in ${entry.projects.length} projects. The project is optional: change it only if it matters.`
    : (STATUS_TEXT[status] ?? "");

  const save = (id) =>
    startTransition(async () => {
      setError("");
      const outcome = await setRecordingProject(recordingId, id || null);
      if (outcome.error) setError(outcome.error);
      else router.refresh();
    });

  const chooseClient = (value) => {
    setPicked(value);
    if (!value) save("");
    else save([...byName.get(value).projects].sort((a, b) => a.name.localeCompare(b.name))[0].id);
  };

  return (
    <>
      <TextField
        select
        size="small"
        fullWidth
        disabled={pending}
        value={picked}
        onChange={(event) => chooseClient(event.target.value)}
        slotProps={{ select: { displayEmpty: true }, htmlInput: { "aria-label": "Client" } }}
        sx={{ mt: 0.75 }}
      >
        <MenuItem value="">
          {!manual && projectId ? `Automatic (${projects.find((p) => p.id === projectId)?.name ?? "project"})` : "Automatic"}
        </MenuItem>
        {options.map(([name, item]) => (
          <MenuItem key={name} value={name}>
            {item.name}
          </MenuItem>
        ))}
      </TextField>
      {entry && entry.projects.length > 1 && (
        <TextField
          select
          size="small"
          fullWidth
          label="Project (optional)"
          disabled={pending}
          value={entry.projects.some((p) => p.id === projectId) ? projectId : ""}
          onChange={(event) => save(event.target.value)}
          slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
          sx={{ mt: 2.25 }}
        >
          <MenuItem value="" disabled>
            Saving...
          </MenuItem>
          {entry.projects.map((project) => (
            <MenuItem key={project.id} value={project.id}>
              {project.name}
            </MenuItem>
          ))}
        </TextField>
      )}
      <Typography color="textSecondary" sx={{ fontSize: 12.5, mt: 0.75 }}>
        {pending ? "Saving..." : statusText}
      </Typography>
      {found.length > 0 && (
        <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", alignItems: "center", gap: 0.75, mt: 1 }}>
          <Typography color="textSecondary" sx={{ fontSize: 12.5 }}>
            Clients found:
          </Typography>
          {found.map(([name, item]) => (
            <Chip key={name} size="small" label={item.name} />
          ))}
        </Stack>
      )}
      {error && (
        <Typography color="error" sx={{ fontSize: 13, mt: 0.5 }}>
          {error}
        </Typography>
      )}
    </>
  );
}
