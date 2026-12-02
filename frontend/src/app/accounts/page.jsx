import { Suspense } from "react";
import { headers } from "next/headers";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import AddLinkIcon from "@mui/icons-material/AddLink";
import { connectFathom } from "@/app/actions/connections";
import { AppShell } from "@/components/app-shell";
import { ConnectionList } from "@/components/connection-list";
import { InviteLinkButton } from "@/components/invite-link-button";
import { MigrationNotice } from "@/components/migration-notice";
import { api, isApiError, isNetworkError } from "@/lib/api";

export const metadata = { title: "Fathom accounts" };

const RESULT_MESSAGES = {
  denied: "The connection was cancelled in Fathom. No account was connected.",
  state: "The connection could not be verified. Please start again from this page.",
  failed: "Fathom did not complete the connection. Please try again.",
  not_configured: "The Fathom OAuth app is not set up on the backend yet.",
};

export default function AccountsPage({ searchParams }) {
  return (
    <AppShell active="accounts" maxWidth={false}>
      <Suspense fallback={<AccountsSkeleton />}>
        <Accounts searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}

async function Accounts({ searchParams }) {
  const params = await searchParams;

  let data;
  try {
    data = await api("/api/connections");
  } catch (error) {
    if (isApiError(error) && error.code === "migration_required") return <MigrationNotice />;
    if (isApiError(error) && error.code === "admin_only") {
      return <Alert severity="warning">Only admins can view this page.</Alert>;
    }
    if (isApiError(error) && error.status === 403) {
      return <Alert severity="warning">Your account does not have access to the Fathom accounts.</Alert>;
    }
    if (isApiError(error) || isNetworkError(error)) {
      return <Alert severity="error">Could not load the Fathom accounts. Make sure the backend is running.</Alert>;
    }
    throw error;
  }

  const errorMessage = typeof params.error === "string" ? RESULT_MESSAGES[params.error] : undefined;

  // Fathom returns people to data.appOrigin. If this page is open on another
  // address (for example localhost), the login and state cookies would be
  // missing there and the connection could not finish.
  const requestHeaders = await headers();
  const currentHost = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const wrongSite = Boolean(data.appOrigin) && new URL(data.appOrigin).host !== currentHost;

  return (
    <>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", mb: 3 }}
      >
        <Box>
          <Typography variant="h4" component="h1">
            Fathom accounts
          </Typography>
          <Typography color="textSecondary">
            Recordings are copied from every account connected here.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: "wrap", flexShrink: 0 }}>
          <InviteLinkButton disabled={!data.oauthConfigured} />
          <form action={connectFathom}>
            <Button type="submit" variant="contained" startIcon={<AddLinkIcon />} disabled={!data.oauthConfigured || wrongSite}>
              Connect Fathom Account
            </Button>
          </form>
        </Stack>
      </Stack>

      <Stack spacing={2} sx={{ mb: 3 }}>
        {params.connected === "1" && (
          <Alert severity="success">
            Fathom account connected. Its recordings are being synced now; transcripts and summaries follow and can take
            a while.
          </Alert>
        )}
        {errorMessage && <Alert severity="error">{errorMessage}</Alert>}
        {wrongSite && (
          <Alert severity="warning">
            To connect your own Fathom account, open this page at{" "}
            <Link href={`${data.appOrigin}/accounts`} sx={{ fontWeight: 600 }}>
              {data.appOrigin}
            </Link>{" "}
            and log in there. Fathom sends you back to that address, so the connection cannot finish from this one.
            Invite links work from anywhere.
          </Alert>
        )}
        {!data.oauthConfigured && (
          <Alert severity="info">
            Connecting accounts needs a Fathom OAuth app. Add FATHOM_OAUTH_CLIENT_ID, FATHOM_OAUTH_CLIENT_SECRET and
            FATHOM_OAUTH_REDIRECT_URI to the backend .env file, then restart the backend.
          </Alert>
        )}
      </Stack>

      {data.items.length > 0 ? (
        <ConnectionList connections={data.items} />
      ) : (
        <Paper variant="outlined" sx={{ px: 3, py: 8, textAlign: "center", borderRadius: 1.5 }}>
          <Typography sx={{ fontWeight: 600, mb: 0.5 }}>No Fathom accounts connected</Typography>
          <Typography color="textSecondary">
            Click “Connect Fathom Account” for your own account, or “Create invite link” to send to the owner of
            another account.
          </Typography>
        </Paper>
      )}
    </>
  );
}

function AccountsSkeleton() {
  return (
    <>
      <Skeleton variant="text" width={260} height={48} />
      <Skeleton variant="text" width={320} sx={{ mb: 3 }} />
      <Skeleton variant="rounded" height={220} />
    </>
  );
}
