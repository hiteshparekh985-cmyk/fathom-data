"use client";

import { useRef, useState, useSyncExternalStore, useTransition } from "react";
import Form from "next/form";
import { useRouter } from "next/navigation";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ListSubheader from "@mui/material/ListSubheader";
import MenuItem from "@mui/material/MenuItem";
import InputAdornment from "@mui/material/InputAdornment";
import Paper from "@mui/material/Paper";
import TextField from "@mui/material/TextField";
import SearchIcon from "@mui/icons-material/Search";
import { DateField } from "./date-field";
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
          // Arrows move from the search box into the list; there the list's
          // own arrow keys and Enter work.
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            event.stopPropagation();
            const items = event.currentTarget.closest("ul").querySelectorAll("li[data-value]");
            // With text typed, Down goes to the first match, not "All clients".
            const first = query && items.length > 1 ? 1 : 0;
            items[event.key === "ArrowDown" ? first : items.length - 1]?.focus();
            return;
          }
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
  const router = useRouter();
  const [clearing, startClearing] = useTransition();
  // No project box, but a link from the Projects page can still carry a
  // project; choosing a client drops it. The URL wins when it changes.
  const [project, setProject] = useState(values.project);
  const [client, setClient] = useState(values.client);
  const [seen, setSeen] = useState(values);
  // What is typed in the search box of the client list.
  const [clientQuery, setClientQuery] = useState("");
  if (seen.project !== values.project || seen.client !== values.client) {
    setSeen(values);
    setProject(values.project);
    setClient(values.client);
  }

  // After React has written the new value into the form.
  const apply = () => setTimeout(() => form.current?.requestSubmit(), 0);

  // One entry per client name. Its value is every id of that name (one per
  // project), comma separated, so the filter matches all of them.
  const byName = new Map();
  for (const c of projects.flatMap((p) => p.clients)) {
    const key = c.name.trim().toLowerCase();
    const entry = byName.get(key) ?? { id: "", label: c.name, ids: [] };
    entry.ids.push(c.id);
    entry.id = entry.ids.join(",");
    byName.set(key, entry);
  }
  const clientOptions = [...byName.values()];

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
      sx={{ p: 1.5, mb: 3, borderRadius: 1.5, position: "relative", overflow: "hidden" }}
    >
      <input type="hidden" name="tz" value={tz} />
      {/* The text of the global search (top bar), kept when a filter changes. */}
      <input type="hidden" name="q" value={values.q} />
      <input type="hidden" name="project" value={project} />
      {/* All filters in one row on wide screens; two rows on medium, stacked on phones. */}
      <Box
        sx={{
          display: "grid",
          gap: 1.5,
          alignItems: "center",
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, minmax(0, 1fr))",
            md: "repeat(3, minmax(0, 1fr))",
            lg: filtered ? "repeat(6, minmax(0, 1fr)) auto" : "repeat(6, minmax(0, 1fr))",
          },
          "& > *": { minWidth: 0 },
        }}
      >
        <TextField
          name="account"
          label="Account"
          defaultValue={values.account}
          size="small"
          key={`account-${values.account}`}
          select
          onChange={apply}
          slotProps={select}
        >
          <MenuItem sx={option} value="">All accounts</MenuItem>
          {accounts.map((account) => (
            <MenuItem key={account.id} value={account.id} sx={option}>
              {account.email ?? `${account.label ?? "Fathom account"} (email not known yet)`}
            </MenuItem>
          ))}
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
            setProject("");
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

        <DateField key={`from-${values.from}`} name="from" label="From" defaultValue={values.from} onChange={apply} />
        <DateField key={`to-${values.to}`} name="to" label="To" defaultValue={values.to} onChange={apply} />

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

        {filtered && (
          <Button
            onClick={() => startClearing(() => router.replace("/dashboard", { scroll: false }))}
            disabled={clearing}
            color="inherit"
            sx={{ height: 40, color: "text.secondary", flex: "0 0 auto" }}
          >
            Clear
          </Button>
        )}
      </Box>
      <FilterProgress loading={clearing} />
    </Paper>
  );
}
