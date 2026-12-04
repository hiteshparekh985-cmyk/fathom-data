"use client";

import { useRef, useSyncExternalStore } from "react";
import Form from "next/form";
import Box from "@mui/material/Box";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import TextField from "@mui/material/TextField";
import { DateField } from "./date-field";
import { FilterProgress } from "./filter-progress";
import { LinkButton } from "./link-button";

const select = { inputLabel: { shrink: true }, select: { displayEmpty: true } };

// Areas of the activity log, for the "Action type" filter.
const ACTIVITY_AREAS = [
  { value: "auth", label: "Logins and passwords" },
  { value: "connection", label: "Fathom accounts" },
  { value: "invite", label: "Invite links" },
  { value: "project", label: "Projects and clients" },
  { value: "user", label: "Users" },
  { value: "recording", label: "Recordings" },
  { value: "sync", label: "Syncs" },
  { value: "server", label: "Server errors" },
];

// Filter bar for the activity log. Every change applies at once.
export function ActivityFilters({ actors, values }) {
  // The visitor's offset from UTC in minutes, so date filters mean their days.
  const tz = useSyncExternalStore(
    () => () => {},
    () => String(-new Date().getTimezoneOffset()),
    () => String(values.tz),
  );
  const form = useRef(null);
  const apply = () => setTimeout(() => form.current?.requestSubmit(), 0);
  const filtered = Boolean(values.actor || values.action || values.from || values.to);

  return (
    <Paper
      component={Form}
      ref={form}
      action="/activity"
      replace
      scroll={false}
      variant="outlined"
      sx={{ p: 2, mb: 4, borderRadius: 1.5, position: "relative", overflow: "hidden" }}
    >
      <input type="hidden" name="tz" value={tz} />
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, alignItems: "center", "& > .MuiTextField-root": { flex: "1 1 170px" } }}>
        <TextField key={`actor-${values.actor}`} name="actor" label="User" defaultValue={values.actor} size="small" select onChange={apply} slotProps={select}>
          <MenuItem value="">All users</MenuItem>
          <MenuItem value="system">System</MenuItem>
          {actors.map((email) => (
            <MenuItem key={email} value={email}>
              {email}
            </MenuItem>
          ))}
        </TextField>
        <TextField key={`action-${values.action}`} name="action" label="Action type" defaultValue={values.action} size="small" select onChange={apply} slotProps={select}>
          <MenuItem value="">All actions</MenuItem>
          {ACTIVITY_AREAS.map((area) => (
            <MenuItem key={area.value} value={area.value}>
              {area.label}
            </MenuItem>
          ))}
        </TextField>
        <DateField key={`from-${values.from}`} name="from" label="From" defaultValue={values.from} onChange={apply} sx={{ flex: "1 1 165px" }} />
        <DateField key={`to-${values.to}`} name="to" label="To" defaultValue={values.to} onChange={apply} sx={{ flex: "1 1 165px" }} />
        <button type="submit" hidden />
        {filtered && (
          <LinkButton href="/activity" color="inherit" sx={{ height: 40, color: "text.secondary", flex: "0 0 auto" }}>
            Clear
          </LinkButton>
        )}
      </Box>
      <FilterProgress />
    </Paper>
  );
}
