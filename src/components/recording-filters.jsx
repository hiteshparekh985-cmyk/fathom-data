"use client";

import { useSyncExternalStore } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import InputAdornment from "@mui/material/InputAdornment";
import Paper from "@mui/material/Paper";
import TextField from "@mui/material/TextField";
import SearchIcon from "@mui/icons-material/Search";
import { DateField } from "./date-field";
import { LinkButton } from "./link-button";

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
          sx: { mt: 0.75, borderRadius: 1.5, boxShadow: "0 12px 32px rgba(15, 23, 42, 0.14)", maxHeight: 320 },
        },
        list: { sx: { p: 0.75 } },
      },
    },
  },
};
const option = { fontSize: 14, borderRadius: 1, minHeight: 36, "&.Mui-selected": { fontWeight: 600 } };

// Filter bar for the recordings list. It is a plain GET form: the choices go
// into the URL and the backend does the filtering, sorting and paging.
export function RecordingFilters({ accounts, values }) {
  // The visitor's offset from UTC in minutes, so date filters mean their days.
  const tz = useSyncExternalStore(
    () => () => {},
    () => String(-new Date().getTimezoneOffset()),
    () => String(values.tz),
  );
  const filtered = Boolean(
    values.q || values.account || values.from || values.to || values.status || values.sort !== "newest",
  );

  return (
    <Paper component="form" action="/dashboard" variant="outlined" sx={{ p: 2, mb: 4, borderRadius: 1.5 }}>
      <input type="hidden" name="tz" value={tz} />
      {/* Fields share each row and wrap as the space narrows; search gets the most room. */}
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, alignItems: "center", "& > .MuiTextField-root": { flex: "1 1 150px" } }}>
        <TextField
          name="q"
          label="Search"
          defaultValue={values.q}
          placeholder="Meeting title"
          size="small"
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

        <DateField key={`from-${values.from}`} name="from" label="From" defaultValue={values.from} sx={{ flex: "1 1 165px" }} />
        <DateField key={`to-${values.to}`} name="to" label="To" defaultValue={values.to} sx={{ flex: "1 1 165px" }} />

        <TextField key={`status-${values.status}`} name="status" label="Status" defaultValue={values.status} size="small" select slotProps={select}>
          <MenuItem sx={option} value="">Any status</MenuItem>
          <MenuItem sx={option} value="complete">Transcript and summary ready</MenuItem>
          <MenuItem sx={option} value="pending">Transcript not fetched yet</MenuItem>
          <MenuItem sx={option} value="incomplete">Missing transcript or summary</MenuItem>
        </TextField>

        <TextField key={`sort-${values.sort}`} name="sort" label="Sort by" defaultValue={values.sort} size="small" select slotProps={select}>
          <MenuItem sx={option} value="newest">Newest first</MenuItem>
          <MenuItem sx={option} value="oldest">Oldest first</MenuItem>
          <MenuItem sx={option} value="title">Title (A to Z)</MenuItem>
        </TextField>

        <Box sx={{ display: "flex", gap: 0.5, flex: "0 0 auto" }}>
          <Button type="submit" variant="contained" sx={{ height: 40 }}>
            Apply
          </Button>
          {filtered && (
            <LinkButton href="/dashboard" color="inherit" sx={{ height: 40, color: "text.secondary" }}>
              Clear
            </LinkButton>
          )}
        </Box>
      </Box>
    </Paper>
  );
}
