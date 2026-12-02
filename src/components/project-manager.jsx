"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Autocomplete from "@mui/material/Autocomplete";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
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
import GroupOutlinedIcon from "@mui/icons-material/GroupOutlined";
import SearchIcon from "@mui/icons-material/Search";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import { deleteProject, importProjects, saveMembers, saveProject } from "@/app/actions/projects";
import { hueOf, initialsOf } from "@/lib/people";
import { PersonAvatar } from "./person-avatar";
import { ProjectRequests } from "./project-requests";

// Projects are shown as cards, laid out like the cards of the Fathom accounts page.
const GRID = {
  display: "grid",
  gap: 2.5,
  gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(3, 1fr)", xl: "repeat(4, 1fr)" },
};
// A client on a card: an outlined pill with the person's picture, big enough to read.
const CLIENT_CHIP = {
  position: "relative", // above the card's stretched link, so the pill takes its own clicks
  maxWidth: "100%",
  height: 34,
  fontSize: 15,
  fontWeight: 500,
  "&& .MuiChip-avatar": { width: 24, height: 24, marginLeft: "4px", marginRight: "-2px", color: "#fff", fontSize: 9.6 },
  "& .MuiChip-label": { px: 1.25 },
};
// The recordings page with this project chosen in its filters, and the client
// too: the given one, or the project's only one.
function recordingsOf(project, client = project.clients.length === 1 ? project.clients[0] : null) {
  const query = new URLSearchParams({ project: project.id });
  if (client) query.set("client", client.id);
  return `/dashboard?${query}`;
}
// Initials from the words of a name only: "Edimi (eDIMI)" gives "EE", not "E(".
const projectInitials = (name) => initialsOf(name.replace(/[^\p{L}\p{N}]+/gu, " ").trim() || name);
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

// canEdit: only admins may add, edit, delete, import or set members (the
// backend checks too). users: the people an admin can add as members
// ({ id, email }); empty for everyone else. Adding someone also lets them
// into the app.
// canRequest: a manager. They may add projects and edit their own, but each
// save only becomes a request an admin must approve. requests: the requests
// waiting for this admin, or this manager's own (see ProjectRequests).
export function ProjectManager({ projects, canEdit, canRequest = false, requests = [], users = [] }) {
  const router = useRouter();
  const fileInput = useRef(null);
  const [editing, setEditing] = useState(null); // { id, name, clients } ; id null = new
  const [removing, setRemoving] = useState(null);
  const [membersOf, setMembersOf] = useState(null); // { project, userIds } while the Members dialog is open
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
      ({ pending: waiting }) => {
        setEditing(null);
        setMessage(
          waiting
            ? { severity: "info", text: "Sent to an admin for approval. Nothing changes until it is approved." }
            : { severity: "success", text: "Project saved. Recordings are being matched again." },
        );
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

  const saveMemberList = () =>
    run(
      () => saveMembers(membersOf.project.id, membersOf.userIds),
      () => {
        setMembersOf(null);
        setMessage({ severity: "success", text: `Members of ${membersOf.project.name} saved.` });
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
    <Box>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", mb: 3 }}>
        <Box>
          <Typography variant="h4" component="h1">
            Projects
          </Typography>
          <Typography color="textSecondary">Recordings are matched to a project by its clients&apos; names.</Typography>
        </Box>
        {(canEdit || canRequest) && (
          // Up to three buttons: wrap onto a second line on narrow screens.
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
            <ProjectRequests requests={requests} projects={projects} isAdmin={canEdit} disabled={pending} />
            {/* Import can change any project by name, so it stays admin-only. */}
            {canEdit && (
              <Button variant="outlined" startIcon={<UploadFileIcon />} disabled={pending} onClick={() => fileInput.current?.click()}>
                Import .csv / .tsv
              </Button>
            )}
            <Button variant="contained" startIcon={<AddIcon />} disabled={pending} onClick={() => setEditing({ id: null, name: "", clients: [blankClient()] })}>
              Add project
            </Button>
          </Stack>
        )}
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
            {canEdit
              ? <>Add one, or import a file with the columns Project, Client, Other spellings (separated by &quot;;&quot;).</>
              : canRequest
                ? "Add one; an admin approves it before it is used."
                : "Ask an admin to add one."}
          </Typography>
        </Paper>
      ) : (
        <>
          <Stack direction="row" spacing={2} sx={{ mb: 2.5, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", rowGap: 1 }}>
            <TextField
              size="small"
              placeholder="Search projects or clients"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              sx={{ width: { xs: "100%", sm: 340 } }}
              slotProps={{
                htmlInput: { "aria-label": "Search projects or clients" },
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

          <Box sx={GRID}>
            {shown.map((project) => (
              <Paper key={project.id} variant="outlined" sx={{ borderRadius: 1.5, display: "flex", flexDirection: "column", minWidth: 0 }}>
                {/* The whole upper part opens the project's recordings: the link on
                    the name is stretched over it. A client's pill, drawn above
                    that, opens the recordings of that client only. */}
                <Box
                  sx={{
                    p: 2.5,
                    flexGrow: 1,
                    position: "relative",
                    borderRadius: "inherit",
                    borderBottomLeftRadius: 0,
                    borderBottomRightRadius: 0,
                    transition: "background-color 140ms",
                    "&:hover": { bgcolor: "rgba(118, 118, 128, 0.06)" },
                  }}
                >
                  <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                    <Avatar
                      aria-hidden="true"
                      sx={{ width: 44, height: 44, fontSize: 15, fontWeight: 700, color: "#fff", bgcolor: `hsl(${hueOf(project.name)} 42% 40%)` }}
                    >
                      {projectInitials(project.name)}
                    </Avatar>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography
                        noWrap
                        title={project.name}
                        component={Link}
                        href={recordingsOf(project)}
                        aria-label={`Recordings of ${project.name}`}
                        sx={{
                          display: "block",
                          fontWeight: 600,
                          color: "inherit",
                          textDecoration: "none",
                          "&::after": { content: '""', position: "absolute", inset: 0, borderRadius: "inherit" },
                          "&:focus-visible": { outline: "none" },
                          "&:focus-visible::after": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
                        }}
                      >
                        {project.name}
                      </Typography>
                      <Typography noWrap color="textSecondary" sx={{ fontSize: 14 }}>
                        {plural(project.clients.length, "client")}
                      </Typography>
                      {requests.some((request) => request.project_id === project.id && request.status === "pending") && (
                        <Chip size="small" color="warning" variant="outlined" label="Change waiting for approval" sx={{ mt: 0.75 }} />
                      )}
                    </Box>
                  </Stack>

                  <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", mt: 2 }}>
                    {project.clients.length === 0 ? (
                      <Typography color="textSecondary" sx={{ fontSize: 13.5, fontStyle: "italic", lineHeight: "32px" }}>
                        No clients yet
                      </Typography>
                    ) : (
                      project.clients.map((client) => (
                        <Tooltip key={client.id} title={client.aliases.length > 0 ? `Also: ${client.aliases.join(", ")}` : ""}>
                          <Chip
                            variant="outlined"
                            component={Link}
                            href={recordingsOf(project, client)}
                            clickable
                            aria-label={`Recordings of ${client.name} in ${project.name}`}
                            avatar={<PersonAvatar name={client.name} size={24} />}
                            label={client.aliases.length > 0 ? `${client.name} +${client.aliases.length}` : client.name}
                            sx={CLIENT_CHIP}
                          />
                        </Tooltip>
                      ))
                    )}
                  </Stack>

                  <Box sx={{ display: "grid", gridTemplateColumns: "auto 1fr", columnGap: 2, rowGap: 0.5, mt: 2, fontSize: 13 }}>
                    <Typography color="textSecondary" sx={{ fontSize: 13 }}>
                      Recordings
                    </Typography>
                    <Typography sx={{ fontSize: 13, fontWeight: 600, textAlign: "right" }}>
                      {(project.recordings ?? 0).toLocaleString("en")}
                    </Typography>
                  </Box>
                </Box>

                {/* Managers get Edit only (as a request); Members and Delete stay admin-only. */}
                {(canEdit || canRequest) && (<>
                <Divider />
                <Box sx={{ px: 2.5, py: 1.5, minHeight: 60, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                  <Box sx={{ display: "flex", gap: 0.5, ml: -0.75 }}>
                    <Button
                      size="small"
                      color="inherit"
                      startIcon={<EditOutlinedIcon />}
                      disabled={pending}
                      aria-label={`Edit ${project.name}`}
                      onClick={() => setEditing({ id: project.id, name: project.name, clients: toRows(project.clients) })}
                      sx={{ color: "text.secondary" }}
                    >
                      Edit
                    </Button>
                    {canEdit && (
                      <Button
                        size="small"
                        color="inherit"
                        startIcon={<GroupOutlinedIcon />}
                        disabled={pending}
                        aria-label={`Members of ${project.name}`}
                        onClick={() => setMembersOf({ project, userIds: project.members ?? [] })}
                        sx={{ color: "text.secondary" }}
                      >
                        Members ({project.members?.length ?? 0})
                      </Button>
                    )}
                  </Box>
                  {canEdit && (
                    <Button color="error" variant="outlined" size="small" disabled={pending} aria-label={`Delete ${project.name}`} onClick={() => setRemoving(project)}>
                      Delete
                    </Button>
                  )}
                </Box>
                </>)}
              </Paper>
            ))}
          </Box>
          {shown.length === 0 && (
            <Typography color="textSecondary" sx={{ py: 6, textAlign: "center" }}>
              No project or client matches &quot;{search}&quot;.
            </Typography>
          )}
        </>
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
              {!canEdit && " An admin approves your changes before they are used."}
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
            {pending ? "Saving..." : !canEdit ? "Send for approval" : editing?.id ? "Save changes" : "Create project"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Who may see this project's recordings. Admins see everything anyway,
          so only non-admin users are offered. */}
      <Dialog
        open={Boolean(membersOf)}
        onClose={(_event, reason) => reason !== "backdropClick" && !pending && setMembersOf(null)}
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
            <GroupOutlinedIcon fontSize="small" />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography component="h2" noWrap sx={{ fontWeight: 600, fontSize: 18 }}>
              Members of {membersOf?.project.name}
            </Typography>
            <Typography color="textSecondary" sx={{ fontSize: 13.5 }}>
              Members can log in and see this project&apos;s recordings, transcripts and videos. Admins always see everything.
            </Typography>
          </Box>
          <IconButton aria-label="Close" onClick={() => setMembersOf(null)} disabled={pending} sx={{ alignSelf: "flex-start" }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <DialogContent dividers sx={{ py: 3 }}>
          <Autocomplete
            multiple
            options={users}
            // Members who are no longer offered (e.g. made admin since) are
            // dropped from the list and removed on save.
            value={users.filter((user) => membersOf?.userIds.includes(user.id))}
            onChange={(_event, picked) => setMembersOf({ ...membersOf, userIds: picked.map((user) => user.id) })}
            getOptionLabel={(user) => user.email}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            filterSelectedOptions
            disabled={pending}
            noOptionsText={users.length === 0 ? "No one has signed up yet" : "No matching people"}
            renderInput={(params) => <TextField {...params} label="People" placeholder="Type an email" autoFocus />}
          />
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          <Button color="inherit" onClick={() => setMembersOf(null)} disabled={pending}>
            Cancel
          </Button>
          <Button variant="contained" onClick={saveMemberList} disabled={pending} sx={{ minWidth: 120 }}>
            {pending ? "Saving..." : "Save members"}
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
