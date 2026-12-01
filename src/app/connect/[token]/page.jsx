import { Suspense } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Skeleton from "@mui/material/Skeleton";
import Typography from "@mui/material/Typography";
import { acceptInvite } from "@/app/actions/connections";
import { APP_NAME } from "@/components/brand";
import { PublicCard } from "@/components/public-card";
import { isApiError, isNetworkError, publicApi } from "@/lib/api";
import { isInviteToken } from "@/lib/fathom-oauth";

export const metadata = { title: "Connect your Fathom account", robots: { index: false } };

// Opened from an invite link, by someone who has no login for this app.
export default function InvitePage({ params }) {
  return (
    <PublicCard>
      <Suspense fallback={<Skeleton variant="rounded" height={180} />}>
        <Invite params={params} />
      </Suspense>
    </PublicCard>
  );
}

async function Invite({ params }) {
  const { token } = await params;

  let usable = isInviteToken(token);
  if (usable) {
    try {
      await publicApi("/public/invites/check", { invite: token });
    } catch (error) {
      if (isNetworkError(error) || (isApiError(error) && error.code !== "invalid_invite")) {
        return <Alert severity="error">This page could not be loaded. Please try again in a moment.</Alert>;
      }
      if (!isApiError(error)) throw error;
      usable = false;
    }
  }

  if (!usable) {
    return (
      <>
        <Typography variant="h5" component="h1" sx={{ mb: 1 }}>
          This link is no longer valid
        </Typography>
        <Typography color="textSecondary">
          It has expired or was already used. Ask the person who sent it for a new link.
        </Typography>
      </>
    );
  }

  return (
    <>
      <Typography variant="h5" component="h1" sx={{ mb: 1 }}>
        Connect your Fathom account
      </Typography>
      <Typography color="textSecondary" sx={{ mb: 1.5 }}>
        You were invited to connect your Fathom account to {APP_NAME}. Fathom will ask you to sign in and approve access.
      </Typography>
      <Typography color="textSecondary" sx={{ mb: 3 }}>
        After you approve, your Fathom recordings, transcripts and summaries are copied into {APP_NAME} and kept up to
        date. Make sure you are signed in to the right Fathom account.
      </Typography>
      <form action={acceptInvite}>
        <input type="hidden" name="invite" value={token} />
        <Button type="submit" variant="contained" size="large" fullWidth>
          Connect Fathom Account
        </Button>
      </form>
    </>
  );
}
