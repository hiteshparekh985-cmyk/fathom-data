"use client";

import { useLayoutEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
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
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import { DataTable } from "./data-table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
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
import UploadFileIcon from "@mui/icons-material/UploadFile";
import { deleteProject, importProjects, previewImport, saveMembers, saveProject } from "@/app/actions/projects";
import { hueOf, initialsOf } from "@/lib/people";
import { PersonAvatar } from "./person-avatar";
import { ProjectRequests } from "./project-requests";

// Projects are shown as a table, styled like the table of the Users page.
// A client in a row: an outlined pill with the person's picture.
const CLIENT_CHIP = {
  maxWidth: "100%",
  height: 28,
  fontSize: 13.5,
  fontWeight: 500,
  "&& .MuiChip-avatar": { width: 20, height: 20, marginLeft: "4px", marginRight: "-2px", color: "#fff", fontSize: 8.5 },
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
// What people are assigned to: the project's clients.
const clientsOf = (project) => project?.clients.map((client) => client.name).join(", ") || project?.name;
const plural = (count, word) => `${count.toLocaleString("en")} ${word}${count === 1 ? "" : "s"}`;

// Shown on hovering a client: every project of that client.
function ClientCard({ client, entries }) {
  return (
    <Box sx={{ width: 280 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, p: 1.5, borderBottom: 1, borderColor: "divider" }}>
        <PersonAvatar name={client.name} size={32} />
        <Box sx={{ minWidth: 0 }}>
          <Typography noWrap sx={{ fontWeight: 600, fontSize: 14 }}>
            {client.name}
          </Typography>
          <Typography color="textSecondary" sx={{ fontSize: 12.5 }}>
            {plural(entries.length, "project")}
          </Typography>
          {client.aliases.length > 0 && (
            <Typography color="textSecondary" sx={{ fontSize: 12.5 }}>
              Also: {client.aliases.join(", ")}
            </Typography>
          )}
        </Box>
      </Box>
      <Box sx={{ maxHeight: 220, overflowY: "auto", p: 0.75 }}>
        {entries.map(({ project, client: own }) => (
          <Box
            key={project.id}
            component={Link}
            href={recordingsOf(project, own)}
            sx={{
              display: "flex",
              justifyContent: "space-between",
              gap: 1.5,
              px: 1,
              py: 0.75,
              borderRadius: 1,
              fontSize: 13.5,
              color: "text.primary",
              textDecoration: "none",
              "&:hover": { bgcolor: "action.hover", color: "primary.main" },
            }}
          >
            <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {project.name}
            </Box>
            <Box component="span" sx={{ color: "text.secondary", whiteSpace: "nowrap" }}>
              {plural(project.recordings ?? 0, "recording")}
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
}
// Theme colours, so the box reads well in both light and dark.
const CARD_SLOT = {
  sx: { p: 0, maxWidth: "none", bgcolor: "background.paper", color: "text.primary", border: 1, borderColor: "divider", borderRadius: 1.5, boxShadow: 8 },
};
const clientKey = (name) => name.trim().toLowerCase();

// Next.js keeps a left page hidden rather than closing it, so an open box would
// still be open on Back. The cleanup runs when the page is hidden and closes it.
function ClientTooltip({ children, ...props }) {
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => () => setOpen(false), []);
  return (
    <Tooltip {...props} open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)}>
      {children}
    </Tooltip>
  );
}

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
  const [importing, setImporting] = useState(null); // { fileName, format, text, preview } while the import preview is open
  const [pending, startTransition] = useTransition();
  const search = useSearchParams().get("q") ?? "";
  // The rows scroll inside the table, and that position is lost while the page
  // is hidden: remember it and put it back.
  const tableRef = useRef(null);
  const scrollTop = useRef(0);
  const hasRows = projects.length > 0;
  useLayoutEffect(() => {
    const box = tableRef.current;
    if (!box) return;
    box.scrollTop = scrollTop.current;
    const remember = () => (scrollTop.current = box.scrollTop);
    box.addEventListener("scroll", remember);
    return () => box.removeEventListener("scroll", remember);
  }, [hasRows]);
  // A click in the Clients or Project cell opens the project's recordings.
  const openRow = (event, project) => {
    // Links and buttons keep their own action; clicks in the hover box are not row clicks.
    if (!event.currentTarget.contains(event.target) || event.target.closest("a, button")) return;
    if (event.ctrlKey || event.metaKey) window.open(recordingsOf(project), "_blank");
    else router.push(recordingsOf(project));
  };
  const updateClient = (index, change) =>
    setEditing({ ...editing, clients: editing.clients.map((row, i) => (i === index ? { ...row, ...change } : row)) });

  const needle = search.trim().toLowerCase();
  const shown = needle
    ? projects.filter((p) =>
        [p.name, ...p.clients.flatMap((c) => [c.name, ...c.aliases])].some((text) => text.toLowerCase().includes(needle)),
      )
    : projects;
  const clientCount = projects.reduce((sum, p) => sum + p.clients.length, 0);
  // Each client name with every project it is in, for the hover box.
  const byClient = new Map();
  for (const project of projects) {
    for (const client of project.clients) {
      const key = clientKey(client.name);
      byClient.set(key, [...(byClient.get(key) ?? []), { project, client }]);
    }
  }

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

  // The client is what counts: a project left unnamed takes its first client's name.
  const firstClient = editing ? toClients(editing.clients)[0]?.name : undefined;
  const projectName = editing?.name.trim() || firstClient || "";

  const save = () =>
    run(
      () => saveProject(editing.id, projectName, toClients(editing.clients)),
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
        setMessage({ severity: "success", text: `People assigned to ${clientsOf(membersOf.project)} saved.` });
      },
    );

  const upload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const format = /\.tsv$|\.txt$/i.test(file.name) ? "tsv" : "csv";
    const text = await file.text();
    // First a preview of what the file would change; nothing is saved yet.
    run(
      () => previewImport(format, text),
      ({ preview }) => setImporting({ fileName: file.name, format, text, preview }),
    );
  };

  const confirmImport = () =>
    run(
      () => importProjects(importing.format, importing.text),
      ({ result }) => {
        setImporting(null);
        setMessage({
          severity: "success",
          text: `Imported: ${result.projectsAdded} new projects, ${result.projectsUpdated} updated, ${result.clientsAdded} new clients${
            result.skippedRows ? `, ${result.skippedRows} rows skipped` : ""
          }.`,
        });
      },
    );

  return (
    <Box>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", mb: 3 }}>
        <Box>
          <Typography variant="h4" component="h1">
            Clients
          </Typography>
          <Typography color="textSecondary">Recordings are matched to clients by name.</Typography>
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
              Add client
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
              ? <>Add one, or import a file with the headings Client, Project (optional), Other spellings (separated by &quot;;&quot;).</>
              : canRequest
                ? "Add one; an admin approves it before it is used."
                : "Ask an admin to add one."}
          </Typography>
        </Paper>
      ) : (
        <>
          {/* The search box is the global one in the top bar (?q= in the URL). */}
          <Stack direction="row" spacing={2} sx={{ mb: 1.5, alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap", rowGap: 1 }}>
            <Typography color="textSecondary" sx={{ fontSize: 14 }}>
              {shown.length === projects.length ? plural(projects.length, "project") : `${shown.length} of ${plural(projects.length, "project")}`} ·{" "}
              {plural(clientCount, "client")}
            </Typography>
          </Stack>

          <DataTable containerRef={tableRef} minWidth={720} maxHeight="calc(100dvh - 120px)">
                <TableHead>
                  <TableRow>
                    <TableCell>Clients</TableCell>
                    <TableCell>Project</TableCell>
                    <TableCell align="right">Recordings</TableCell>
                    {canEdit && <TableCell align="right">Assigned people</TableCell>}
                    {(canEdit || canRequest) && <TableCell align="right">Actions</TableCell>}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {shown.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} align="center" sx={{ py: 6, color: "text.secondary" }}>
                        No project or client matches &quot;{search}&quot;.
                      </TableCell>
                    </TableRow>
                  )}
                  {shown.map((project) => (
                    <TableRow key={project.id} hover>
                      <TableCell onClick={(event) => openRow(event, project)} sx={{ cursor: "pointer" }}>
                        <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap" }}>
                          {project.clients.length === 0 ? (
                            <Typography color="textSecondary" sx={{ fontSize: 13.5, fontStyle: "italic" }}>
                              No clients yet
                            </Typography>
                          ) : (
                            project.clients.map((client) => (
                              <ClientTooltip
                                key={client.id}
                                title={<ClientCard client={client} entries={byClient.get(clientKey(client.name))} />}
                                slotProps={{ tooltip: CARD_SLOT }}
                              >
                                <Chip
                                  variant="outlined"
                                  component={Link}
                                  href={recordingsOf(project, client)}
                                  clickable
                                  aria-label={`Recordings of ${client.name} in ${project.name}`}
                                  avatar={<PersonAvatar name={client.name} size={20} />}
                                  label={client.aliases.length > 0 ? `${client.name} +${client.aliases.length}` : client.name}
                                  sx={CLIENT_CHIP}
                                />
                              </ClientTooltip>
                            ))
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell onClick={(event) => openRow(event, project)} sx={{ maxWidth: 360, cursor: "pointer" }}>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
                          <Avatar
                            aria-hidden="true"
                            sx={{ width: 36, height: 36, fontSize: 13, fontWeight: 700, color: "#fff", bgcolor: `hsl(${hueOf(project.name)} 42% 40%)` }}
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
                              sx={{ display: "block", fontWeight: 600, fontSize: 14, color: "inherit", textDecoration: "none", "&:hover": { textDecoration: "underline" } }}
                            >
                              {project.name}
                            </Typography>
                            {requests.some((request) => request.project_id === project.id && request.status === "pending") && (
                              <Chip size="small" color="warning" variant="outlined" label="Change waiting for approval" sx={{ mt: 0.5 }} />
                            )}
                          </Box>
                        </Box>
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600, fontSize: 14 }}>
                        {(project.recordings ?? 0).toLocaleString("en")}
                      </TableCell>
                      {canEdit && (
                        <TableCell align="right" sx={{ color: "text.secondary", fontSize: 14 }}>
                          {project.members?.length ?? 0}
                        </TableCell>
                      )}
                      {/* Managers get Edit only (as a request); Members and Delete stay admin-only. */}
                      {(canEdit || canRequest) && (
                        <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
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
                          {canEdit && (
                            <Tooltip title="Assigned people">
                              <span>
                                <IconButton
                                  size="small"
                                  disabled={pending}
                                  aria-label={`People assigned to ${clientsOf(project)}`}
                                  onClick={() => setMembersOf({ project, userIds: project.members ?? [] })}
                                >
                                  <GroupOutlinedIcon fontSize="small" />
                                </IconButton>
                              </span>
                            </Tooltip>
                          )}
                          {canEdit && (
                            <Tooltip title="Delete">
                              <span>
                                <IconButton size="small" color="error" disabled={pending} aria-label={`Delete ${project.name}`} onClick={() => setRemoving(project)}>
                                  <DeleteOutlineIcon fontSize="small" />
                                </IconButton>
                              </span>
                            </Tooltip>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </DataTable>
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
              {editing?.id ? "Edit client" : "New client"}
            </Typography>
            <Typography color="textSecondary" sx={{ fontSize: 13.5 }}>
              Meetings are added when the client attends, is invited, or is named often.
              {!canEdit && " An admin approves your changes before they are used."}
            </Typography>
          </Box>
          <IconButton aria-label="Close" onClick={() => setEditing(null)} disabled={pending} sx={{ alignSelf: "flex-start" }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <DialogContent dividers sx={{ py: 3 }}>
          <Stack direction="row" sx={{ alignItems: "baseline", justifyContent: "space-between" }}>
            <Typography sx={FIELD_LABEL}>Clients</Typography>
            <Typography color="textSecondary" sx={{ fontSize: 12.5 }}>
              {plural(editing ? toClients(editing.clients).length : 0, "client")}
            </Typography>
          </Stack>
          <Typography color="textSecondary" sx={{ fontSize: 13, mb: 1.5 }}>
            Enter each name as it appears in meetings. Separate other names with commas.
          </Typography>

          <Stack spacing={1.25}>
            {editing?.clients.map((row, index) => (
              <Stack key={row.key} direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" } }}>
                <TextField
                  size="small"
                  label="Client name"
                  placeholder="e.g. Oscar"
                  autoFocus={index === 0}
                  value={row.name}
                  onChange={(e) => updateClient(index, { name: e.target.value })}
                  slotProps={{ htmlInput: { maxLength: 120, "aria-label": `Client ${index + 1} name` } }}
                  sx={{ flex: 1 }}
                />
                <TextField
                  size="small"
                  label="Other names used (optional)"
                  placeholder="e.g. Oscar Sanchez, Osc"
                  value={row.aliases}
                  onChange={(e) => updateClient(index, { aliases: e.target.value })}
                  slotProps={{ htmlInput: { "aria-label": `Client ${index + 1} other names` } }}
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
            Add another client
          </Button>

          <Typography component="label" htmlFor="project-name" sx={{ ...FIELD_LABEL, mt: 3.5 }}>
            Project name (optional)
          </Typography>
          <TextField
            id="project-name"
            fullWidth
            placeholder="Left blank, the client's name is used"
            value={editing?.name ?? ""}
            onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            slotProps={{ htmlInput: { maxLength: 120 } }}
          />
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          <Button color="inherit" onClick={() => setEditing(null)} disabled={pending}>
            Cancel
          </Button>
          <Button variant="contained" onClick={save} disabled={pending || !firstClient} sx={{ minWidth: 120 }}>
            {pending ? "Saving..." : !canEdit ? "Send for approval" : editing?.id ? "Save changes" : "Add client"}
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
              People assigned to {clientsOf(membersOf?.project)}
            </Typography>
            <Typography color="textSecondary" sx={{ fontSize: 13.5 }}>
              They can log in and see this client&apos;s recordings, transcripts and videos. Admins always see everything.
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
            {pending ? "Saving..." : "Save"}
          </Button>
        </DialogActions>
      </Dialog>

      <ImportPreviewDialog importing={importing} pending={pending} onClose={() => setImporting(null)} onConfirm={confirmImport} />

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

// What an import would do, shown before anything is saved: totals on top,
// then one row per client of the file, grouped by project. Import saves it all.
const IMPORT_STATUS = {
  new: { label: "New project", color: "success" },
  updated: { label: "Updated", color: "info" },
  unchanged: { label: "No change", color: "text" },
};
// A soft tinted pill or tile in one of the palette colors ("text" = grey).
const tint = (color, alpha) =>
  color === "text" ? `rgba(var(--mui-palette-text-primaryChannel) / ${alpha / 2})` : `rgba(var(--mui-palette-${color}-mainChannel) / ${alpha})`;
const ink = (color) => (color === "text" ? "text.secondary" : `${color}.main`);
const softPill = (color) => ({
  display: "inline-flex",
  alignItems: "center",
  height: 24,
  px: 1.25,
  borderRadius: 999,
  fontSize: 12.5,
  fontWeight: 600,
  whiteSpace: "nowrap",
  color: ink(color),
  bgcolor: tint(color, 0.14),
});
const PREVIEW_TABLE = {
  tableLayout: "fixed",
  minWidth: 640,
  "& th": {
    bgcolor: "background.paper",
    backgroundImage: "linear-gradient(rgba(var(--mui-palette-text-primaryChannel) / 0.04), rgba(var(--mui-palette-text-primaryChannel) / 0.04))",
    fontSize: 14,
    fontWeight: 700,
    color: "text.primary",
    py: 1.5,
    px: 2,
  },
  "& td": { fontSize: 14, py: 1.5, px: 2, height: 52, verticalAlign: "middle" },
  // A stronger line where the next project starts.
  "& tr.project-start > td": { borderTop: "2px solid", borderTopColor: "divider" },
  "& tbody tr:first-of-type > td": { borderTop: 0 },
};

function StatTile({ value, label, color }) {
  const muted = value === 0;
  return (
    <Box
      sx={{
        px: 2,
        py: 1.5,
        borderRadius: 1.5,
        bgcolor: muted ? tint("text", 0.08) : tint(color, 0.12),
        border: "1px solid",
        borderColor: muted ? "divider" : tint(color, 0.28),
      }}
    >
      <Typography sx={{ fontSize: 26, fontWeight: 700, lineHeight: 1.1, color: muted ? "text.disabled" : ink(color) }}>
        {value.toLocaleString("en")}
      </Typography>
      <Typography sx={{ fontSize: 13, fontWeight: 500, color: muted ? "text.disabled" : "text.secondary", mt: 0.25 }}>{label}</Typography>
    </Box>
  );
}

function ImportPreviewDialog({ importing, pending, onClose, onConfirm }) {
  const preview = importing?.preview;
  const updated = preview ? preview.projects.filter((project) => project.status === "updated").length : 0;
  const changes = preview ? preview.projectsAdded + updated : 0;
  const note = !preview
    ? ""
    : changes === 0
      ? "Everything in this file is already saved."
      : [preview.projectsAdded && `${plural(preview.projectsAdded, "project")} will be added`, updated && `${plural(updated, "project")} updated`]
          .filter(Boolean)
          .join(", ") + ".";

  return (
    <Dialog open={Boolean(importing)} onClose={(_event, reason) => reason !== "backdropClick" && !pending && onClose()} fullWidth maxWidth="md">
      <DialogTitle component="div" sx={{ display: "flex", alignItems: "center", gap: 1.5, pr: 1.5 }}>
        <Box
          aria-hidden
          sx={{ width: 40, height: 40, borderRadius: 1.5, display: "grid", placeItems: "center", color: "primary.main", bgcolor: tint("primary", 0.14) }}
        >
          <UploadFileIcon fontSize="small" />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography component="h2" sx={{ fontWeight: 600, fontSize: 18 }}>
            Import preview
          </Typography>
          <Typography noWrap color="textSecondary" title={importing?.fileName} sx={{ fontSize: 13.5 }}>
            {importing?.fileName}
          </Typography>
        </Box>
        <IconButton aria-label="Close" onClick={onClose} disabled={pending} sx={{ alignSelf: "flex-start" }}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers sx={{ py: 2.5 }}>
        {preview && (
          <>
            <Box sx={{ display: "grid", gap: 1.5, mb: 2.5, gridTemplateColumns: { xs: "repeat(2, 1fr)", sm: "repeat(4, 1fr)" } }}>
              <StatTile value={preview.projectsAdded} label="New projects" color="success" />
              <StatTile value={updated} label="Updated" color="info" />
              <StatTile value={preview.clientsAdded} label="New clients" color="primary" />
              <StatTile value={preview.skippedRows} label="Rows skipped" color="warning" />
            </Box>

            {preview.projects.length === 0 ? (
              <Paper variant="outlined" sx={{ py: 5, px: 3, textAlign: "center", borderRadius: 1.5 }}>
                <Typography sx={{ fontWeight: 600, mb: 0.5 }}>No projects found in this file</Typography>
                <Typography color="textSecondary" sx={{ fontSize: 14 }}>
                  Expected headings: Client, Project (optional), Other spellings (separated by &quot;;&quot;).
                </Typography>
              </Paper>
            ) : (
              <DataTable minWidth={640} maxHeight="50vh" sx={PREVIEW_TABLE}>
                    <colgroup>
                      <col style={{ width: "32%" }} />
                      <col style={{ width: "24%" }} />
                      <col style={{ width: "28%" }} />
                      <col style={{ width: "16%" }} />
                    </colgroup>
                    <TableHead>
                      <TableRow>
                        <TableCell>Project</TableCell>
                        <TableCell>Client</TableCell>
                        <TableCell>Other spellings</TableCell>
                        <TableCell align="right">Status</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {preview.projects.map((project) => {
                        const status = IMPORT_STATUS[project.status];
                        const rows = project.clients.length > 0 ? project.clients : [null];
                        return rows.map((client, index) => (
                          <TableRow key={`${project.name}-${client?.name ?? ""}`} className={index === 0 ? "project-start" : undefined}>
                            {index === 0 && (
                              <TableCell rowSpan={rows.length}>
                                <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, minWidth: 0 }}>
                                  <Avatar
                                    aria-hidden="true"
                                    sx={{ width: 30, height: 30, fontSize: 11.5, fontWeight: 700, color: "#fff", bgcolor: `hsl(${hueOf(project.name)} 42% 40%)` }}
                                  >
                                    {projectInitials(project.name)}
                                  </Avatar>
                                  <Typography noWrap title={project.name} sx={{ fontWeight: 600, fontSize: 14 }}>
                                    {project.name}
                                  </Typography>
                                </Box>
                              </TableCell>
                            )}
                            <TableCell>
                              {client ? (
                                <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
                                  <PersonAvatar name={client.name} size={24} />
                                  <Typography noWrap title={client.name} sx={{ fontSize: 14 }}>
                                    {client.name}
                                  </Typography>
                                  {client.isNew && project.status !== "new" && (
                                    <Box component="span" sx={{ ...softPill("success"), height: 20, px: 1, fontSize: 11.5 }}>
                                      New
                                    </Box>
                                  )}
                                </Box>
                              ) : (
                                <Typography component="span" color="textSecondary" sx={{ fontSize: 14, fontStyle: "italic" }}>
                                  No client
                                </Typography>
                              )}
                            </TableCell>
                            <TableCell>
                              {client && client.aliases.length > 0 ? (
                                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                                  {client.aliases.map((alias) => {
                                    const fresh = !client.isNew && client.newAliases.includes(alias);
                                    return (
                                      <Chip
                                        key={alias}
                                        size="small"
                                        variant="outlined"
                                        color={fresh ? "success" : "default"}
                                        label={alias}
                                        title={fresh ? "New spelling" : undefined}
                                        sx={{ height: 22, fontSize: 12.5 }}
                                      />
                                    );
                                  })}
                                </Box>
                              ) : (
                                <Typography component="span" sx={{ color: "text.disabled", fontSize: 14 }}>
                                  -
                                </Typography>
                              )}
                            </TableCell>
                            {index === 0 && (
                              <TableCell rowSpan={rows.length} align="right">
                                <Box component="span" sx={softPill(status.color)}>
                                  {status.label}
                                </Box>
                              </TableCell>
                            )}
                          </TableRow>
                        ));
                      })}
                    </TableBody>
                  </DataTable>
            )}
          </>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
        <Typography color="textSecondary" sx={{ fontSize: 13.5, mr: "auto" }}>
          {note} Nothing is saved until you click Import.
        </Typography>
        <Button color="inherit" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button variant="contained" onClick={onConfirm} disabled={pending || changes === 0} sx={{ minWidth: 140 }}>
          {pending ? "Importing..." : changes === 0 ? "Nothing to import" : `Import ${plural(changes, "project")}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
