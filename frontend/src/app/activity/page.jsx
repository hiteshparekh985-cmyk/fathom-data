import { Suspense } from "react";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Skeleton from "@mui/material/Skeleton";
import Typography from "@mui/material/Typography";
import { ActivityFilters } from "@/components/activity-filters";
import { ActivityTable } from "@/components/activity-table";
import { AppShell } from "@/components/app-shell";
import { api, isApiError, isNetworkError } from "@/lib/api";

export const metadata = { title: "Activity" };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export default function ActivityPage({ searchParams }) {
  return (
    <AppShell active="activity" maxWidth={false}>
      <Suspense fallback={<ActivitySkeleton />}>
        <Activity searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}

// Reads the filters from the URL, dropping anything that is not a valid value.
function readFilters(params) {
  const text = (name) => (typeof params[name] === "string" ? params[name] : "");
  const tz = Number.parseInt(text("tz"), 10);
  return {
    actor: text("actor") === "system" || /^[^\s@]+@[^\s@]+$/.test(text("actor")) ? text("actor") : "",
    action: /^[a-z_]+(\.[a-z_]+)?$/.test(text("action")) ? text("action") : "",
    from: DAY.test(text("from")) ? text("from") : "",
    to: DAY.test(text("to")) ? text("to") : "",
    tz: Number.isInteger(tz) && Math.abs(tz) <= 840 ? tz : 0,
  };
}

// Start of a calendar day in the visitor's timezone, as a UTC instant.
function dayStart(value, tzMinutes, addDays = 0) {
  const [year, month, date] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + addDays) - tzMinutes * 60000).toISOString();
}

async function Activity({ searchParams }) {
  const filters = readFilters(await searchParams);
  // The filters as the backend wants them. The table asks for the next
  // batches with these same filters as the reader scrolls.
  const query = new URLSearchParams();
  if (filters.actor) query.set("actor", filters.actor);
  if (filters.action) query.set("action", filters.action);
  if (filters.from) query.set("from", dayStart(filters.from, filters.tz));
  if (filters.to) query.set("to", dayStart(filters.to, filters.tz, 1));

  let data;
  try {
    data = await api(`/api/activity?${query}&page=1`);
  } catch (error) {
    if (isApiError(error) && error.code === "migration_required") {
      return (
        <Alert severity="warning">
          <AlertTitle>Database update needed</AlertTitle>
          Open the Supabase SQL Editor, paste the contents of{" "}
          <code>backend/supabase/migrations/20261202000000_activity_log.sql</code>, run it, then reload this page.
        </Alert>
      );
    }
    if (isApiError(error) && error.code === "admin_only") {
      return <Alert severity="warning">Only admins can view this page.</Alert>;
    }
    if (isApiError(error) && error.status === 403) {
      return <Alert severity="warning">Your account does not have access to the activity log.</Alert>;
    }
    if (isApiError(error) || isNetworkError(error)) {
      return <Alert severity="error">Could not load the activity. Make sure the backend is running.</Alert>;
    }
    throw error;
  }

  return (
    <>
      <Box sx={{ mb: 3 }}>
        <Typography variant="h4" component="h1">
          Activity
        </Typography>
        <Typography color="textSecondary">
          {data.total.toLocaleString("en")} {data.total === 1 ? "event" : "events"}, newest first
        </Typography>
      </Box>

      <ActivityFilters actors={data.actors} values={filters} />

      {data.items.length === 0 ? (
        <Paper variant="outlined" sx={{ px: 3, py: 8, textAlign: "center", borderRadius: 1.5 }}>
          <Typography sx={{ fontWeight: 600 }}>No activity found</Typography>
        </Paper>
      ) : (
        // A new key for new filters makes the table start over from the top.
        <ActivityTable key={query.toString()} initial={data} query={query.toString()} />
      )}
    </>
  );
}

function ActivitySkeleton() {
  return (
    <>
      <Skeleton variant="text" width={180} height={48} />
      <Skeleton variant="text" width={300} sx={{ mb: 3 }} />
      <Skeleton variant="rounded" height={74} sx={{ mb: 4, borderRadius: 1.5 }} />
      <Skeleton variant="rounded" height={420} />
    </>
  );
}
