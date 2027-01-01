import { Suspense } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { AppShell } from "@/components/app-shell";
import { LinkButton } from "@/components/link-button";
import { NewMeetingsAlert } from "@/components/new-meetings-alert";
import { MigrationNotice } from "@/components/migration-notice";
import { Pager } from "@/components/pager";
import { RecordingFilters } from "@/components/recording-filters";
import { RecordingList } from "@/components/recording-list";
import { SyncButton } from "@/components/sync-button";
import { api, isApiError, isNetworkError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";

export const metadata = { title: "Recordings" };

const SORTS = ["newest", "oldest", "title"];
const STATUSES = ["complete", "pending", "incomplete"];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[0-9a-f-]{36}$/i;

export default function DashboardPage({ searchParams }) {
  return (
    <AppShell active="recordings" maxWidth={false}>
      <Suspense fallback={<RecordingsSkeleton />}>
        <Recordings searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}

// Reads the filters from the URL, dropping anything that is not a valid value.
function readFilters(params) {
  const text = (name) => (typeof params[name] === "string" ? params[name] : "");
  const tz = Number.parseInt(text("tz"), 10);
  return {
    q: text("q").trim().slice(0, 100),
    account: /^[0-9a-f-]{36}$/i.test(text("account")) ? text("account") : "",
    from: DAY.test(text("from")) ? text("from") : "",
    to: DAY.test(text("to")) ? text("to") : "",
    status: STATUSES.includes(text("status")) ? text("status") : "",
    project: ID.test(text("project")) || ["unassigned", "review"].includes(text("project")) ? text("project") : "",
    client: text("client").split(",").every((id) => ID.test(id)) ? text("client") : "",
    sort: SORTS.includes(text("sort")) ? text("sort") : "newest",
    tz: Number.isInteger(tz) && Math.abs(tz) <= 840 ? tz : 0,
    page: Math.max(1, Number.parseInt(text("page"), 10) || 1),
  };
}

// Query string for the given filters, leaving out the ones at their default.
function toQuery(filters) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    const isDefault = value === "" || (name === "sort" && value === "newest") || (name === "page" && value === 1) || (name === "tz" && value === 0);
    if (!isDefault) query.set(name, String(value));
  }
  return query.toString();
}

async function Recordings({ searchParams }) {
  const filters = readFilters(await searchParams);
  // Syncing and the Fathom accounts are admin-only (the backend enforces it);
  // other users only see the recordings shared with them.
  const { admin } = await getCurrentUser();

  let data;
  let sync;
  try {
    [data, sync] = await Promise.all([api(`/api/recordings?${toQuery(filters)}`), api("/api/sync")]);
  } catch (error) {
    if (isApiError(error)) return <Problem error={error} />;
    if (isNetworkError(error)) return <Problem />;
    throw error;
  }

  const pageCount = Math.max(1, Math.ceil(data.total / data.pageSize));
  const selected = data.accounts.find((account) => account.id === filters.account);
  const filtered = Boolean(filters.q || filters.account || filters.from || filters.to || filters.status || filters.project || filters.client);

  const clientIds = filters.client.split(",");
  const client = data.projects.flatMap((p) => p.clients).find((c) => clientIds.includes(c.id));

  return (
    <>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", mb: 2.5 }}
      >
        <Box>
          <Typography variant="h4" component="h1">
            Recordings
          </Typography>
          <Typography color="textSecondary">
            {data.total.toLocaleString("en")} {data.total === 1 ? "recording" : "recordings"}
            {client && ` for ${client.name}`}
            {selected && ` from ${selected.email ?? selected.label ?? "this account"}`}
            {!selected && !client && data.accounts.length > 1 && ` from ${data.accounts.length} accounts`}
          </Typography>
        </Box>
        {admin && <SyncButton initialStatus={sync} />}
      </Stack>

      <NewMeetingsAlert />
      {admin && <AttentionNotice accounts={data.accounts} />}

      <RecordingFilters accounts={data.accounts} projects={data.projects} values={filters} />

      {data.items.length > 0 ? (
        <RecordingList items={data.items} projects={data.projects} grouped={filters.sort !== "title"} />
      ) : (
        <Paper variant="outlined" sx={{ px: 3, py: 8, textAlign: "center", borderRadius: 1.5 }}>
          <Typography sx={{ fontWeight: 600, mb: 0.5 }}>
            {filtered ? "No recordings match these filters" : admin ? "No recordings yet" : "No recordings shared with you yet"}
          </Typography>
          <Typography color="textSecondary" sx={{ mb: filtered || !admin || data.accounts.length > 0 ? 0 : 2 }}>
            {filtered
              ? "Change or clear the filters to see more."
              : !admin
                ? "Ask an admin to add you to a project."
                : data.accounts.length > 0
                  ? "Click “Sync from Fathom” to bring in your meetings."
                  : "Connect a Fathom account to bring in its meetings."}
          </Typography>
          {admin && !filtered && data.accounts.length === 0 && (
            <LinkButton href="/accounts" variant="contained">
              Connect Fathom Account
            </LinkButton>
          )}
        </Paper>
      )}

      {pageCount > 1 && (
        <Pager
          page={Math.min(filters.page, pageCount)}
          pageCount={pageCount}
          total={data.total}
          pageSize={data.pageSize}
          basePath="/dashboard"
          query={toQuery({ ...filters, page: 1 })}
        />
      )}
    </>
  );
}

// Tells the visitor when an account stopped syncing, so missing recordings
// are not a surprise.
function AttentionNotice({ accounts }) {
  const broken = accounts.filter((account) => account.status !== "active");
  if (broken.length === 0) return null;
  const names = broken.map((account) => account.email ?? account.label ?? "A Fathom account").join(", ");
  const expired = broken.some((account) => account.status === "expired");
  return (
    <Alert
      severity="warning"
      sx={{ mb: 3, alignItems: "center" }}
      action={
        <LinkButton href="/accounts" color="inherit" size="small" sx={{ fontWeight: 600, whiteSpace: "nowrap" }}>
          View accounts
        </LinkButton>
      }
    >
      {broken.length === 1 ? "One Fathom account is" : `${broken.length} Fathom accounts are`} not syncing: {names}.{" "}
      {expired ? "Reconnect it to keep new recordings coming in." : "The last sync failed; it will be tried again automatically."}
    </Alert>
  );
}

function Problem({ error }) {
  if (error?.code === "migration_required") return <MigrationNotice />;
  if (error?.status === 403) {
    return (
      <Alert severity="warning">
        Your account does not have access to the recordings. Ask an admin to add you to a project.
      </Alert>
    );
  }
  return (
    <Alert severity="error">
      {error
        ? "Could not load the recordings. Please try again."
        : "Could not reach the backend. Make sure it is running."}
    </Alert>
  );
}

function RecordingsSkeleton() {
  return (
    <>
      <Skeleton variant="text" width={220} height={48} />
      <Skeleton variant="text" width={140} sx={{ mb: 3 }} />
      <Skeleton variant="rounded" height={74} sx={{ mb: 4, borderRadius: 1.5 }} />
      <Skeleton variant="rounded" height={360} />
    </>
  );
}
