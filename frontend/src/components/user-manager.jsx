"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import LockResetIcon from "@mui/icons-material/LockReset";
import SearchIcon from "@mui/icons-material/Search";
import { addUser, removeUser, resetUserPassword, saveUser } from "@/app/actions/users";

const ROLES = [
  { value: "admin", label: "Admin", color: "error", help: "Full access, manages users and projects." },
  { value: "manager", label: "Manager", color: "warning", help: "Requests project changes; admin approves." },
  { value: "developer", label: "Developer", color: "primary", help: "Sees recordings of assigned projects." },
];
const roleInfo = (value) => ROLES.find((role) => role.value === value) ?? ROLES[2];

const when = (iso) =>
  iso ? new Date(iso).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" }) : "Never";

export function UserManager({ users, meId }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  // form: null | { id (null = new), email, name, role }
  const [form, setForm] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  // Shown once after adding a user or resetting a password: { email, password }
  const [secret, setSecret] = useState(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    return users.filter(
      (user) =>
        (roleFilter === "all" || user.role === roleFilter) &&
        (!text || user.email.includes(text) || user.name.toLowerCase().includes(text)),
    );
  }, [users, query, roleFilter]);

  const counts = useMemo(
    () => Object.fromEntries(ROLES.map((role) => [role.value, users.filter((user) => user.role === role.value).length])),
    [users],
  );

  // Runs a server action; on success closes what is open and reloads the list.
  function run(action, onDone) {
    setError("");
    startTransition(async () => {
      const result = await action();
      if (result.error) {
        setError(result.error);
        return;
      }
      onDone?.(result);
      router.refresh();
    });
  }

  function submitForm() {
    const { id, email, name, role } = form;
    run(
      () => (id ? saveUser(id, name.trim(), role) : addUser(email.trim(), name.trim(), role)),
      (result) => {
        setForm(null);
        if (!id) setSecret({ email: result.user.email, password: result.password, isNew: true });
      },
    );
  }

  function copyPassword() {
    navigator.clipboard.writeText(secret.password).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  const valid = form && form.name.trim() && (form.id || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()));

  return (
    <>
      <Box sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 2, flexWrap: "wrap", mb: 3 }}>
        <Box>
          <Typography variant="h4" component="h1">
            Users
          </Typography>
          <Typography color="textSecondary">
            {users.length} {users.length === 1 ? "person" : "people"}: {counts.admin} admin, {counts.manager} manager,{" "}
            {counts.developer} developer
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => {
            setError("");
            setForm({ id: null, email: "", name: "", role: "developer" });
          }}
        >
          Add user
        </Button>
      </Box>

      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mb: 2 }}>
        <TextField
          size="small"
          placeholder="Search by name or email"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          sx={{ flex: 1, maxWidth: { sm: 360 } }}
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
        <TextField select size="small" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)} sx={{ minWidth: 160 }}>
          <MenuItem value="all">All roles</MenuItem>
          {ROLES.map((role) => (
            <MenuItem key={role.value} value={role.value}>
              {role.label}
            </MenuItem>
          ))}
        </TextField>
      </Stack>

      <Paper variant="outlined" sx={{ borderRadius: 1.5, overflow: "hidden" }}>
        <TableContainer>
          <Table sx={{ minWidth: 640 }}>
            <TableHead>
              <TableRow>
                <TableCell>User</TableCell>
                <TableCell>Role</TableCell>
                <TableCell>Added</TableCell>
                <TableCell>Last sign-in</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {shown.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 6 }}>
                    <Typography sx={{ fontWeight: 600 }}>No users found</Typography>
                  </TableCell>
                </TableRow>
              )}
              {shown.map((user) => {
                const role = roleInfo(user.role);
                const isMe = user.id === meId;
                return (
                  <TableRow key={user.id} hover>
                    <TableCell>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                        <Avatar sx={{ width: 36, height: 36, fontSize: 15, bgcolor: "action.selected", color: "text.primary" }}>
                          {(user.name || user.email)[0].toUpperCase()}
                        </Avatar>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography sx={{ fontWeight: 600, fontSize: 14 }}>
                            {user.name || user.email}
                            {isMe && <Chip size="small" label="You" sx={{ ml: 1, height: 20 }} />}
                          </Typography>
                          {user.name && (
                            <Typography color="textSecondary" sx={{ fontSize: 13 }}>
                              {user.email}
                            </Typography>
                          )}
                        </Box>
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" variant="outlined" color={role.color} label={role.label} />
                    </TableCell>
                    <TableCell sx={{ color: "text.secondary", fontSize: 14 }}>{when(user.createdAt)}</TableCell>
                    <TableCell sx={{ color: "text.secondary", fontSize: 14 }}>{when(user.lastSignInAt)}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      <Tooltip title="Edit">
                        <IconButton
                          size="small"
                          aria-label={`Edit ${user.email}`}
                          onClick={() => {
                            setError("");
                            setForm({ id: user.id, email: user.email, name: user.name, role: user.role });
                          }}
                        >
                          <EditOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Reset password">
                        <span>
                          <IconButton
                            size="small"
                            aria-label={`Reset password for ${user.email}`}
                            disabled={pending}
                            onClick={() =>
                              run(
                                () => resetUserPassword(user.id),
                                (result) => setSecret({ email: user.email, password: result.password, isNew: false }),
                              )
                            }
                          >
                            <LockResetIcon fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title={isMe ? "You cannot delete yourself" : "Delete"}>
                        <span>
                          <IconButton
                            size="small"
                            color="error"
                            aria-label={`Delete ${user.email}`}
                            disabled={isMe}
                            onClick={() => {
                              setError("");
                              setToDelete(user);
                            }}
                          >
                            <DeleteOutlinedIcon fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
      {error && !form && !toDelete && (
        <Alert severity="error" sx={{ mt: 2 }} onClose={() => setError("")}>
          {error}
        </Alert>
      )}

      {/* Add / edit */}
      <Dialog open={Boolean(form)} onClose={pending ? undefined : () => setForm(null)} fullWidth maxWidth="xs">
        <DialogTitle>{form?.id ? "Edit user" : "Add user"}</DialogTitle>
        <DialogContent dividers sx={{ py: 3 }}>
          {form && (
            <Stack spacing={2.5}>
              <TextField label="Full name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} autoFocus fullWidth required />
              <TextField
                label="Email"
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                disabled={Boolean(form.id)}
                helperText={form.id ? "The email cannot be changed." : undefined}
                fullWidth
                required
              />
              <TextField
                select
                label="Role"
                value={form.role}
                onChange={(event) => setForm({ ...form, role: event.target.value })}
                helperText={roleInfo(form.role).help}
                fullWidth
              >
                {ROLES.map((role) => (
                  <MenuItem key={role.value} value={role.value}>
                    {role.label}
                  </MenuItem>
                ))}
              </TextField>
              {!form.id && (
                <Typography color="textSecondary" sx={{ fontSize: 13 }}>
                  A password is generated for you to share. No email is sent.
                </Typography>
              )}
              {error && <Alert severity="error">{error}</Alert>}
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          <Button onClick={() => setForm(null)} disabled={pending}>
            Cancel
          </Button>
          <Button variant="contained" onClick={submitForm} disabled={!valid} loading={pending}>
            {form?.id ? "Save" : "Add user"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete */}
      <Dialog open={Boolean(toDelete)} onClose={pending ? undefined : () => setToDelete(null)} fullWidth maxWidth="xs">
        <DialogTitle>Delete user?</DialogTitle>
        <DialogContent>
          <Typography>
            <strong>{toDelete?.email}</strong> will lose access and be removed from all projects. This cannot be undone.
          </Typography>
          {error && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {error}
            </Alert>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
          <Button onClick={() => setToDelete(null)} disabled={pending}>
            Cancel
          </Button>
          <Button color="error" variant="contained" loading={pending} onClick={() => run(() => removeUser(toDelete.id), () => setToDelete(null))}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>

      {/* Password, shown once */}
      <Dialog open={Boolean(secret)} onClose={() => setSecret(null)} fullWidth maxWidth="xs">
        <DialogTitle>{secret?.isNew ? "User added" : "New password"}</DialogTitle>
        <DialogContent>
          <Typography color="textSecondary" sx={{ mb: 2 }}>
            Share this password with <strong>{secret?.email}</strong>. It is shown only once: passwords cannot be read later, but you can
            reset it any time to get a new one.
          </Typography>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1,
              px: 2,
              py: 1.25,
              border: 1,
              borderColor: "divider",
              borderRadius: 1.5,
              bgcolor: "action.hover",
            }}
          >
            <Typography sx={{ fontFamily: "monospace", fontSize: 18, letterSpacing: "0.04em", userSelect: "all" }}>{secret?.password}</Typography>
            <Tooltip title={copied ? "Copied" : "Copy"}>
              <IconButton onClick={copyPassword} aria-label="Copy password">
                <ContentCopyIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
          {secret?.isNew && (
            <Typography color="textSecondary" sx={{ mt: 2, fontSize: 13 }}>
              Non-admins reach the app once they are added to a project (Projects, Members).
            </Typography>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="contained" onClick={() => setSecret(null)}>
            Done
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
