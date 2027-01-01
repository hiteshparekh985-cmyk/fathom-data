import { Suspense } from "react";
import { redirect } from "next/navigation";
import Alert from "@mui/material/Alert";
import Paper from "@mui/material/Paper";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { AppShell } from "@/components/app-shell";
import { LinkButton } from "@/components/link-button";
import { Pager } from "@/components/pager";
import { RecordingList } from "@/components/recording-list";
import { api, isApiError, isNetworkError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";

export const metadata = { title: "Unmapped" };

// Recordings with no client, for admins and managers to sort.
export default function UnmappedPage({ searchParams }) {
  return (
    <AppShell active="unmapped" maxWidth={false}>
      <Suspense fallback={<Skeleton variant="rounded" height={360} />}>
        <Unmapped searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}

async function Unmapped({ searchParams }) {
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page, 10) || 1);
  const none = params.view === "none"; // the calls marked "No client"
  const { admin, manager } = await getCurrentUser();
  if (!admin && !manager) redirect("/dashboard");

  let data;
  try {
    data = await api(`/api/recordings?project=${none ? "none" : "unassigned"}&page=${page}`);
  } catch (error) {
    if (isApiError(error) || isNetworkError(error)) {
      return <Alert severity="error">Could not load the recordings. Please try again.</Alert>;
    }
    throw error;
  }
  const pageCount = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <>
      <Typography variant="h4" component="h1">
        Unmapped
      </Typography>
      <Typography color="textSecondary" sx={{ mb: 2 }}>
        {data.total.toLocaleString("en")} {data.total === 1 ? "recording" : "recordings"}{" "}
        {none ? "marked as no client" : "with no client"}
      </Typography>
      <Stack direction="row" spacing={1} sx={{ mb: 2.5 }}>
        <LinkButton href="/unmapped" variant={none ? "outlined" : "contained"}>
          Unmapped
        </LinkButton>
        <LinkButton href="/unmapped?view=none" variant={none ? "contained" : "outlined"}>
          No client
        </LinkButton>
      </Stack>
      {data.total === 0 ? (
        <Paper variant="outlined" sx={{ px: 3, py: 8, textAlign: "center", borderRadius: 1.5 }}>
          <Typography sx={{ fontWeight: 600 }}>{none ? "No calls marked as no client" : "Everything is mapped"}</Typography>
        </Paper>
      ) : (
        <RecordingList items={data.items} projects={data.projects} sortable back={`from=${none ? "no-client" : "unmapped"}&page=${page}`} />
      )}
      {pageCount > 1 && (
        <Pager page={Math.min(page, pageCount)} pageCount={pageCount} total={data.total} pageSize={data.pageSize} basePath="/unmapped" query={none ? "view=none" : ""} />
      )}
    </>
  );
}
