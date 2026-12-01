"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import Form from "next/form";
import Box from "@mui/material/Box";
import ListSubheader from "@mui/material/ListSubheader";
import MenuItem from "@mui/material/MenuItem";
import InputAdornment from "@mui/material/InputAdornment";
import Paper from "@mui/material/Paper";
import TextField from "@mui/material/TextField";
import SearchIcon from "@mui/icons-material/Search";
import { DateField } from "./date-field";
import { LinkButton } from "./link-button";
import { FilterProgress } from "./filter-progress";

const shrink = { inputLabel: { shrink: true } };
// Drop-down lists drawn by the app (not the browser), so they match the rest
// of the page. The chosen value still travels in the form under the field's name.
const select = {
  ...shrink,
  select: {
    displayEmpty: true,
    MenuProps: {
      slotProps: {
        paper: {
          variant: "outlined",
          elevation: 0,
          // A long list still scrolls (wheel, touch, arrow keys); the bar itself is not drawn.
          sx: {
            mt: 0.75,
            borderRadius: 1.5,
            boxShadow: "0 12px 32px rgba(15, 23, 42, 0.14)",
            maxHeight: 320,
            scrollbarWidth: "none",
            "&::-webkit-scrollbar": { display: "none" },
          },
        },
        list: { sx: { p: 0.75 } },
      },
    },
  },
};
const option = { fontSize: 14, borderRadius: 1, minHeight: 36, "&.Mui-selected": { fontWeight: 600 } };
const SEARCH_DELAY_MS = 500;

// A drop-down with a search box on top: the list opens with the cursor in the
// box, and the typed text is forgotten when the list closes.
const searchable = (setQuery) => ({
  ...select,
  select: {
    ...select.select,
    onClose: () => setQuery(""),
    MenuProps: { ...select.select.MenuProps, autoFocus: false },
  },
});

const matches = (label, query) => label.toLowerCase().includes(query.trim().toLowerCase());

// The search box of such a drop-down. Called as a function, not used as a
// component: the list only accepts its rows as direct children.
function searchRow(query, setQuery, label) {
  return (
    <ListSubheader sx={{ p: 0, pb: 0.75, lineHeight: "normal", bgcolor: "background.paper", borderRadius: 1 }}>
      <TextField
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        // Typing must not jump to a row that starts with the typed letter.
        onKeyDown={(event) => {
          if (event.key !== "Escape") event.stopPropagation();
        }}
        placeholder={label}
        size="small"
        fullWidth
        autoFocus
        slotProps={{
          htmlInput: { "aria-label": label, maxLength: 100 },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
          },
        }}
      />
    </ListSubheader>
  );
}

// Filter bar for the recordings list. The choices go into the URL and the
// backend does the filtering, sorting and paging. Every change applies at
// once; next/form updates the list without reloading the page.
export function RecordingFilters({ accounts, projects, values }) {
  // The visitor's offset from UTC in minutes, so date filters mean their days.
  const tz = useSyncExternalStore(
    () => () => {},
    () => String(-new Date().getTimezoneOffset()),
    () => String(values.tz),
  );
  const form = useRef(null);
  const typing = useRef(null);
  // Project and client are linked (the client list depends on the project), so
  // they are kept here; the URL wins when it changes (e.g. "Clear").
  const [project, setProject] = useState(values.project);
  const [client, setClient] = useState(values.client);
  const [seen, setSeen] = useState(values);
  // What is typed in the search box of the project and of the client list.
  const [projectQuery, setProjectQuery] = useState("");
  const [clientQuery, setClientQuery] = useState("");
  if (seen.project !== values.project || seen.client !== values.client) {
    setSeen(values);
    setProject(values.project);
    setClient(values.client);
  }

  // After React has written the new value into the form.
  const apply = () => setTimeout(() => form.current?.requestSubmit(), 0);
  const applySoon = () => {
    clearTimeout(typing.current);
    typing.current = setTimeout(apply, SEARCH_DELAY_MS);
  };

  const chosenProject = projects.find((p) => p.id === project);
  const clientOptions = chosenProject
    ? chosenProject.clients.map((c) => ({ id: c.id, label: c.name }))
    : projects.flatMap((p) => p.clients.map((c) => ({ id: c.id, label: `${c.name} (${p.name})` })));

  const filtered = Boolean(
    values.q || values.account || values.from || values.to || values.status || values.project || values.client || values.sort !== "newest",
  );

  return (
    <Paper
      component={Form}
      ref={form}
      action="/dashboard"
      replace
      scroll={false}
      variant="outlined"
      sx={{ p: 2, mb: 4, borderRadius: 1.5, position: "relative", overflow: "hidden" }}
    >
      <input type="hidden" name="tz" value={tz} />
      {/* Fields share each row and wrap as the space narrows; search gets the most room. */}
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, alignItems: "center", "& > .MuiTextField-root": { flex: "1 1 150px" } }}>
        <TextField
          name="q"
          label="Search"
          defaultValue={values.q}
          placeholder="Meeting title"
          size="small"
          onChange={applySoon}
          sx={{ "&&": { flex: "2 1 220px" } }}
          slotProps={{
            ...shrink,
            htmlInput: { maxLength: 100 },
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
            },
          }}
        />

        <TextField
          name="account"
          label="Account"
          defaultValue={values.account}
          size="small"
          key={`account-${values.account}`}
          select
          onChange={apply}
          slotProps={select}
          sx={{ "&&": { flex: "1.4 1 170px" } }}
        >
          <MenuItem sx={option} value="">All accounts</MenuItem>
          {accounts.map((account) => (
            <MenuItem key={account.id} value={account.id} sx={option}>
              {account.email ?? `${account.label ?? "Fathom account"} (email not known yet)`}
            </MenuItem>
          ))}
        </TextField>

        <TextField
          name="project"
          label="Project"
          value={project}
          size="small"
          select
          onChange={(event) => {
            setProject(event.target.value);
            setClient("");
            apply();
          }}
          slotProps={searchable(setProjectQuery)}
          sx={{ "&&": { flex: "1.4 1 170px" } }}
        >
          {searchRow(projectQuery, setProjectQuery, "Search projects")}
          <MenuItem sx={option} value="">All projects</MenuItem>
          {/* The chosen one always stays in the list, so the field keeps showing it. */}
          {projects
            .filter((p) => p.id === project || matches(p.name, projectQuery))
            .map((p) => (
              <MenuItem key={p.id} value={p.id} sx={option}>
                {p.name}
              </MenuItem>
            ))}
          {(project === "unassigned" || matches("No project found", projectQuery)) && (
            <MenuItem sx={option} value="unassigned">No project found</MenuItem>
          )}
          {(project === "review" || matches("Needs review (two projects matched)", projectQuery)) && (
            <MenuItem sx={option} value="review">Needs review (two projects matched)</MenuItem>
          )}
        </TextField>

        <TextField
          name="client"
          label="Client"
          value={client}
          size="small"
          select
          disabled={clientOptions.length === 0}
          onChange={(event) => {
            setClient(event.target.value);
            apply();
          }}
          slotProps={searchable(setClientQuery)}
        >
          {searchRow(clientQuery, setClientQuery, "Search clients")}
          <MenuItem sx={option} value="">All clients</MenuItem>
          {clientOptions
            .filter((c) => c.id === client || matches(c.label, clientQuery))
            .map((c) => (
              <MenuItem key={c.id} value={c.id} sx={option}>
                {c.label}
              </MenuItem>
            ))}
        </TextField>

        <DateField key={`from-${values.from}`} name="from" label="From" defaultValue={values.from} onChange={apply} sx={{ flex: "1 1 165px" }} />
        <DateField key={`to-${values.to}`} name="to" label="To" defaultValue={values.to} onChange={apply} sx={{ flex: "1 1 165px" }} />

        <TextField key={`status-${values.status}`} name="status" label="Status" defaultValue={values.status} size="small" select onChange={apply} slotProps={select}>
          <MenuItem sx={option} value="">Any status</MenuItem>
          <MenuItem sx={option} value="complete">Transcript and summary ready</MenuItem>
          <MenuItem sx={option} value="pending">Transcript not fetched yet</MenuItem>
          <MenuItem sx={option} value="incomplete">Missing transcript or summary</MenuItem>
        </TextField>

        <TextField key={`sort-${values.sort}`} name="sort" label="Sort by" defaultValue={values.sort} size="small" select onChange={apply} slotProps={select}>
          <MenuItem sx={option} value="newest">Newest first</MenuItem>
          <MenuItem sx={option} value="oldest">Oldest first</MenuItem>
          <MenuItem sx={option} value="title">Title (A to Z)</MenuItem>
        </TextField>

        {/* Lets Enter in the search box apply at once. */}
        <button type="submit" hidden />
        {filtered && (
          <LinkButton href="/dashboard" color="inherit" sx={{ height: 40, color: "text.secondary", flex: "0 0 auto" }}>
            Clear
          </LinkButton>
        )}
      </Box>
      <FilterProgress />
    </Paper>
  );
}
