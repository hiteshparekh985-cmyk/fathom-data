"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Chip from "@mui/material/Chip";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { setRecordingProject } from "@/app/actions/projects";
import { MAPPED, UNDONE } from "@/lib/events";

const STATUS_TEXT = {
  auto: "Matched automatically: a client was on this call.",
  unsure: "Matched automatically, but not certain: a client was only mentioned.",
  review: "More than one project fits this call. Please choose.",
  manual: "Selected by you. It will not change automatically.",
  unassigned: "No client was found on this call.",
};

const key = (name) => name.trim().toLowerCase();
const NONE = "__none"; // the "No client" choice

// The recording's client, with a drop-down to set it by hand. A client that
// exists in several projects (same name) asks which project. "Automatic"
// hands the recording back to matching (it can take a moment to be matched again).
export function ProjectPicker({ recordingId, projectId, status, clientIds, projects, onSaved }) {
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
  const [picked, setPicked] = useState(() => {
    if (manual && !projectId) return NONE;
    return manual ? (found.find(([, entry]) => entry.projects.some((p) => p.id === projectId))?.[0] ?? "") : "";
  });
  // After Undo, show the earlier choice again, even if the page data never changed.
  useEffect(() => {
    const reset = (event) => {
      if (event.detail?.recordingId !== recordingId) return;
      const { previous } = event.detail;
      if (previous?.noClient) {
        setPicked(NONE);
        return;
      }
      const earlier = projects.flatMap((p) => p.clients).find((c) => c.id === previous?.clientId);
      setPicked(earlier ? key(earlier.name) : "");
    };
    window.addEventListener(UNDONE, reset);
    return () => window.removeEventListener(UNDONE, reset);
  }, [recordingId, projects]);

  const entry = picked ? byName.get(picked) : null;
  // A client in several projects: the first project (by name) is saved, and
  // the project drop-down below can change it. Access follows the client.
  const several = Boolean(entry) && entry.projects.length > 1;
  const statusText = several
    ? `${entry.name} is in ${entry.projects.length} projects. The project is optional: change it only if it matters.`
    : manual && !projectId
      ? "Marked as no client. It will not be matched automatically."
      : (STATUS_TEXT[status] ?? "");

  // `name` is the chosen client; its id inside the project is saved with it.
  const save = (id, name = picked, noClient = false) =>
    startTransition(async () => {
      setError("");
      const clientId = projects.find((p) => p.id === id)?.clients.find((c) => key(c.name) === name)?.id ?? null;
      const outcome = await setRecordingProject(recordingId, id || null, clientId, noClient);
      if (outcome.error) setError(outcome.error);
      else {
        if (id || noClient) {
          const previous = manual ? { projectId, clientId: clientIds[0] ?? null, noClient: !projectId } : null;
          window.dispatchEvent(new CustomEvent(MAPPED, { detail: { recordingId, name: byName.get(name)?.name, previous } }));
        } else {
          // Back to automatic: the mapping was removed.
          window.dispatchEvent(new Event(UNDONE));
        }
        router.refresh();
        onSaved?.();
      }
    });

  const chooseClient = (value) => {
    setPicked(value);
    if (!value) save("");
    else if (value === NONE) save("", "", true);
    else save([...byName.get(value).projects].sort((a, b) => a.name.localeCompare(b.name))[0].id, value);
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
        <MenuItem value={NONE}>No client</MenuItem>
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
