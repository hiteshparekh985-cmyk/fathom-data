"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import SearchIcon from "@mui/icons-material/Search";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import { deleteProject, importProjects, saveProject } from "@/app/actions/projects";
import { PersonAvatar } from "./person-avatar";

// One list row: project | clients | actions. On narrow screens the clients
// move under the project.
const ROW = {
  display: "grid",
  gridTemplateColumns: { xs: "1fr auto", md: "minmax(240px, 1fr) 2fr 84px" },
  gridTemplateAreas: { xs: '"project actions" "clients clients"', md: "none" },
  "& > :nth-of-type(1)": { gridArea: { xs: "project", md: "auto" } },
  "& > :nth-of-type(2)": { gridArea: { xs: "clients", md: "auto" } },
  "& > :nth-of-type(3)": { gridArea: { xs: "actions", md: "auto" } },
  columnGap: 3,
  rowGap: 1.25,
  alignItems: "center",
  px: 2.5,
};
const FIELD_LABEL = { display: "block", fontWeight: 600, fontSize: 14, mb: 0.75 };
const plural = (count, word) => `${count.toLocaleString("en")} ${word}${count === 1 ? "" : "s"}`;

// In the form each client is a row: name + other spellings typed as
// "Oscar Sanchez, Osc". `key` only keeps React rows stable while editing.
let nextKey = 0;
const blankClient = () => ({ key: nextKey++, name: "", aliases: "" });
const toRows = (clients) =>
  clients.length > 0 ? clients.map((c) => ({ key: nextKey++, name: c.name, aliases: c.aliases.join(", ") })) : [blankClient()];
const toClients = (rows) =>
  rows
    .map((row) => ({ name: row.name.trim(), aliases: row.aliases.split(/[,;|]/).map((a) => a.trim()).filter(Boolean) }))
    .filter((client) => client.name);

export function ProjectManager({ projects }) {
  const router = useRouter();
  const fileInput = useRef(null);
  const [editing, setEditing] = useState(null); // { id, name, clients } ; id null = new
  const [removing, setRemoving] = useState(null);
  const [message, setMessage] = useState(null); // { severity, text }
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const updateClient = (index, change) =>
    setEditing({ ...editing, clients: editing.clients.map((row, i) => (i === index ? { ...row, ...change } : row)) });

  const needle = search.trim().toLowerCase();
  const shown = needle
    ? projects.filter((p) =>
        [p.name, ...p.clients.flatMap((c) => [c.name, ...c.aliases])].some((text) => text.toLowerCase().includes(needle)),
      )
    : projects;
  const clientCount = projects.reduce((sum, p) => sum + p.clients.length, 0);

  const run = (action, done) =>
    startTransition(async () => {
      const outcome = await action();
      if (outcome.error) {
        setMessage({ severity: "error", text: outcome.error });
        return;
      }
      done(outcome);
      router.refresh();
    });

  const save = () =>
    run(
      () => saveProject(editing.id, editing.name.trim(), toClients(editing.clients)),
      () => {
        setEditing(null);
        setMessage({ severity: "success", text: "Project saved. Recordings are being matched again." });
      },
    );

  const remove = () =>
    run(
      () => deleteProject(removing.id),
      () => {
        setRemoving(null);
        setMessage({ severity: "success", text: "Project deleted. Its recordings are being matched again." });
      },
    );

  const upload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const format = /\.tsv$|\.txt$/i.test(file.name) ? "tsv" : "csv";
    const text = await file.text();
    run(
      () => importProjects(format, text),
      ({ result }) =>
        setMessage({
          severity: "success",
          text: `Imported: ${result.projectsAdded} new projects, ${result.projectsUpdated} updated, ${result.clientsAdded} new clients${
            result.skippedRows ? `, ${result.skippedRows} rows skipped` : ""
          }.`,
        }),
    );
  };

  return (
    <Box sx={{ maxWidth: 1120, mx: "auto" }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", mb: 3 }}>
        <Box>
          <Typography variant="h4" component="h1">
            Projects
          </Typography>
          <Typography color="textSecondary">Recordings are matched to a project by its clients&apos; names.</Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" startIcon={<UploadFileIcon />} disabled={pending} onClick={() => fileInput.current?.click()}>
            Import .csv / .tsv
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} disabled={pending} onClick={() => setEditing({ id: null, name: "", clients: [blankClient()] })}>
            Add project
          </Button>
        </Stack>
      </Stack>
      <input ref={fileInput} type="file" accept=".csv,.tsv,.txt" hidden onChange={upload} />

      {message && (
        <Alert severity={message.severity} onClose={() => setMessage(null)} sx={{ mb: 3 }}>
          {message.text}
        </Alert>
      )}

      {projects.length === 0 ? (
        <Paper variant="outlined" sx={{ px: 3, py: 8, textAlign: "center", borderRadius: 1.5 }}>
          <Typography sx={{ fontWeight: 600, mb: 0.5 }}>No projects yet</Typography>
          <Typography color="textSecondary">
            Add one, or import a file with the columns Project, Client, Other spellings (separated by &quot;;&quot;).
          </Typography>
        </Paper>
      ) : (
        <Paper variant="outlined" sx={{ borderRadius: 1.5, overflow: "hidden" }}>
          <Stack direction="row" spacing={2} sx={{ p: 2, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", rowGap: 1 }}>
            <TextField
              size="small"
              placeholder="Search projects or clients"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              sx={{ width: { xs: "100%", sm: 340 } }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon fontSize="small" />
                    </InputAdornment>
                  ),
                },
              }}
            />
            <Typography color="textSecondary" sx={{ fontSize: 14 }}>
              {shown.length === projects.length ? plural(projects.length, "project") : `${shown.length} of ${plural(projects.length, "project")}`} ·{" "}
              {plural(clientCount, "client")}
            </Typography>
          </Stack>
          <Box sx={{ ...ROW, py: 1, bgcolor: "rgba(118, 118, 128, 0.08)", borderTop: "1px solid", borderColor: "divider" }}>
            {["Project", "Clients", ""].map((label) => (
              <Typography key={label} sx={{ fontSize: 12, fontWeight: 600, color: "text.secondary", textTransform: "uppercase", letterSpacing: 0.5 }}>
                {label}
              </Typography>
            ))}
          </Box>
          {shown.map((project) => (
            <Box
              key={project.id}
              sx={{
                ...ROW,
                py: 1.75,
                borderTop: "1px solid",
                borderColor: "divider",
                transition: "background-color 140ms",
                "&:hover": { bgcolor: "rgba(118, 118, 128, 0.07)" },
                "& .row-actions": { opacity: 0, transition: "opacity 140ms" },
                "&:hover .row-actions, &:focus-within .row-actions": { opacity: 1 },
                "@media (hover: none)": { "& .row-actions": { opacity: 1 } },
              }}
            >
              <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", minWidth: 0 }}>
                <Box
                  aria-hidden
                  sx={{
                    width: 38,
                    height: 38,
                    flexShrink: 0,
                    borderRadius: 1.25,
                    display: "grid",
                    placeItems: "center",
                    fontWeight: 700,
                    fontSize: 15,
                    color: "primary.main",
                    bgcolor: "rgba(var(--mui-palette-primary-mainChannel) / 0.14)",
                  }}
                >
                  {project.name.trim().charAt(0).toUpperCase()}
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography noWrap title={project.name} sx={{ fontWeight: 600, fontSize: 15 }}>
                    {project.name}
                  </Typography>
                  <Typography color="textSecondary" sx={{ fontSize: 12.5 }}>
                    {plural(project.recordings ?? 0, "recording")}
                  </Typography>
                </Box>
              </Stack>

              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, minWidth: 0 }}>
                {project.clients.length === 0 ? (
                  <Typography color="textSecondary" sx={{ fontSize: 14, fontStyle: "italic" }}>
                    No clients yet
                  </Typography>
                ) : (
                  project.clients.map((client) => (
                    <Tooltip key={client.id} title={client.aliases.length > 0 ? `Also: ${client.aliases.join(", ")}` : ""}>
                      <Chip
                        avatar={<PersonAvatar name={client.name} size={22} />}
                        label={client.aliases.length > 0 ? `${client.name} +${client.aliases.length}` : client.name}
                        sx={{ fontSize: 13.5, fontWeight: 500, bgcolor: "rgba(118, 118, 128, 0.14)", border: "none" }}
                      />
                    </Tooltip>
                  ))
                )}
              </Box>

              <Stack direction="row" spacing={0.5} className="row-actions" sx={{ justifyContent: "flex-end" }}>
                <Tooltip title="Edit">
                  <span>
                    <IconButton
                      size="small"
                      disabled={pending}
                      aria-label={`Edit ${project.name}`}
                      onClick={() => setEditing({ id: project.id, name: project.name, clients: toRows(project.clients) })}
                    >
                      <EditOutlinedIcon fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
                <Tooltip title="Delete">
                  <span>
                    <IconButton size="small" color="error" disabled={pending} aria-label={`Delete ${project.name}`} onClick={() => setRemoving(project)}>
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
              </Stack>
            </Box>
          ))}
          {shown.length === 0 && (
            <Typography color="textSecondary" sx={{ py: 6, textAlign: "center", borderTop: "1px solid", borderColor: "divider" }}>
              No project or client matches &quot;{search}&quot;.
            </Typography>
          )}
        </Paper>
      )}

      {/* A click outside does not close the form (typed text would be lost, and
          some screenshot tools pass clicks through); only Cancel, Save or Esc do. */}
      <Dialog
        open={Boolean(editing)}
        onClose={(_event, reason) => reason !== "backdropClick" && !pending && setEditing(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle component="div" sx={{ display: "flex", alignItems: "center", gap: 1.5, pr: 1.5 }}>
          <Box
            aria-hidden
            sx={{
              width: 40,
              height: 40,
              borderRadius: 1.5,
              display: "grid",
              placeItems: "center",
              color: "primary.main",
              bgcolor: "rgba(var(--mui-palette-primary-mainChannel) / 0.14)",
            }}
          >
            <FolderOutlinedIcon fontSize="small" />
          </Box>
          <Box sx={{ flex: 1 }}>
            <Typography component="h2" sx={{ fontWeight: 600, fontSize: 18 }}>
              {editing?.id ? "Edit project" : "New project"}
            </Typography>
            <Typography color="textSecondary" sx={{ fontSize: 13.5 }}>
              Recordings where these clients speak or are invited go to this project.
            </Typography>
          </Box>
          <IconButton aria-label="Close" onClick={() => setEditing(null)} disabled={pending} sx={{ alignSelf: "flex-start" }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <DialogContent dividers sx={{ py: 3 }}>
          <Typography component="label" htmlFor="project-name" sx={FIELD_LABEL}>
            Project name
          </Typography>
          <TextField
            id="project-name"
            fullWidth
            placeholder="e.g. C-Chandler-Oscar"
            value={editing?.name ?? ""}
            onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            slotProps={{ htmlInput: { maxLength: 120 } }}
            autoFocus
          />

          <Stack direction="row" sx={{ alignItems: "baseline", justifyContent: "space-between", mt: 3.5 }}>
            <Typography sx={FIELD_LABEL}>Clients</Typography>
            <Typography color="textSecondary" sx={{ fontSize: 12.5 }}>
              {plural(editing ? toClients(editing.clients).length : 0, "client")}
            </Typography>
          </Stack>
          <Typography color="textSecondary" sx={{ fontSize: 13, mb: 1.5 }}>
            Add other spellings if Fathom may show the name differently, separated by commas.
          </Typography>

          <Stack spacing={1.25}>
            {editing?.clients.map((row, index) => (
              <Stack key={row.key} direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" } }}>
                <TextField
                  size="small"
                  placeholder="Client name, e.g. Oscar"
                  value={row.name}
                  onChange={(e) => updateClient(index, { name: e.target.value })}
                  slotProps={{ htmlInput: { maxLength: 120, "aria-label": `Client ${index + 1} name` } }}
                  sx={{ flex: 1 }}
                />
                <TextField
                  size="small"
                  placeholder="Other spellings, e.g. Oscar Sanchez"
                  value={row.aliases}
                  onChange={(e) => updateClient(index, { aliases: e.target.value })}
                  slotProps={{ htmlInput: { "aria-label": `Client ${index + 1} other spellings` } }}
                  sx={{ flex: 1.3 }}
                />
                <Tooltip title="Remove client">
                  <span>
                    <IconButton
                      size="small"
                      aria-label={`Remove client ${index + 1}`}
                      disabled={editing.clients.length === 1 && !row.name && !row.aliases}
                      onClick={() =>
                        setEditing({
                          ...editing,
                          clients: editing.clients.length === 1 ? [blankClient()] : editing.clients.filter((_, i) => i !== index),
                        })
                      }
                    >
                      <CloseIcon fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
              </Stack>
            ))}
          </Stack>
          <Button
            startIcon={<AddIcon />}
            size="small"
            onClick={() => setEditing({ ...editing, clients: [...editing.clients, blankClient()] })}
            sx={{ mt: 1.5 }}
          >
            Add client
          </Button>
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          <Button color="inherit" onClick={() => setEditing(null)} disabled={pending}>
            Cancel
          </Button>
          <Button variant="contained" onClick={save} disabled={pending || !editing?.name.trim()} sx={{ minWidth: 120 }}>
            {pending ? "Saving..." : editing?.id ? "Save changes" : "Create project"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(removing)}
        onClose={(_event, reason) => reason !== "backdropClick" && !pending && setRemoving(null)}
        fullWidth
        maxWidth="xs"
        aria-labelledby="delete-title"
      >
        <DialogContent sx={{ pt: 4, px: 3.5, pb: 1, textAlign: "center" }}>
          <Box
            aria-hidden
            sx={{
              width: 56,
              height: 56,
              mx: "auto",
              mb: 2,
              borderRadius: "50%",
              display: "grid",
              placeItems: "center",
              color: "error.main",
              bgcolor: "rgba(var(--mui-palette-error-mainChannel) / 0.14)",
            }}
          >
            <WarningAmberRoundedIcon />
          </Box>
          <Typography id="delete-title" component="h2" sx={{ fontWeight: 600, fontSize: 19, mb: 1 }}>
            Delete this project?
          </Typography>
          <Typography color="textSecondary" sx={{ fontSize: 14.5, lineHeight: 1.6 }}>
            <Box component="strong" sx={{ color: "text.primary", fontWeight: 600 }}>
              {removing?.name}
            </Box>{" "}
            and its {plural(removing?.clients.length ?? 0, "client")} will be removed. This cannot be undone.
          </Typography>

          <Box
            sx={{
              mt: 2.5,
              p: 1.75,
              borderRadius: 1.5,
              textAlign: "left",
              fontSize: 13.5,
              lineHeight: 1.6,
              color: "text.secondary",
              bgcolor: "rgba(118, 118, 128, 0.12)",
            }}
          >
            {plural(removing?.recordings ?? 0, "recording")} will lose this project and be matched again. The recordings themselves
            are not deleted.
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3.5, pt: 2.5, pb: 3, gap: 1.25, "& > :not(style) ~ :not(style)": { ml: 0 } }}>
          <Button fullWidth variant="outlined" color="inherit" onClick={() => setRemoving(null)} disabled={pending} sx={{ height: 42 }}>
            Cancel
          </Button>
          <Button fullWidth variant="contained" color="error" onClick={remove} disabled={pending} sx={{ height: 42 }}>
            {pending ? "Deleting..." : "Delete project"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
