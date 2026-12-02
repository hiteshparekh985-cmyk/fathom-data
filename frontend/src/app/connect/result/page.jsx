import { Suspense } from "react";
import Skeleton from "@mui/material/Skeleton";
import Typography from "@mui/material/Typography";
import { PublicCard } from "@/components/public-card";

export const metadata = { title: "Fathom connection", robots: { index: false } };

const RESULTS = {
  connected: {
    title: "Your Fathom account is connected",
    body: "Your recordings are being copied now. You can close this page.",
  },
  denied: {
    title: "Nothing was connected",
    body: "Access was not approved in Fathom. Open the invite link again if you change your mind.",
  },
  invalid: {
    title: "This link is no longer valid",
    body: "It has expired or was already used. Ask the person who sent it for a new link.",
  },
  state: {
    title: "The connection could not be verified",
    body: "Open the invite link again and complete it in the same browser.",
  },
  failed: {
    title: "The connection did not complete",
    body: "Fathom did not finish the connection. Open the invite link and try again.",
  },
};

// Where someone who used an invite link ends up. Shows no account details.
export default function InviteResultPage({ searchParams }) {
  return (
    <PublicCard>
      <Suspense fallback={<Skeleton variant="rounded" height={90} />}>
        <Result searchParams={searchParams} />
      </Suspense>
    </PublicCard>
  );
}

async function Result({ searchParams }) {
  const { status } = await searchParams;
  const result = (typeof status === "string" && Object.hasOwn(RESULTS, status) && RESULTS[status]) || RESULTS.failed;
  return (
    <>
      <Typography variant="h5" component="h1" sx={{ mb: 1 }}>
        {result.title}
      </Typography>
      <Typography color="textSecondary">{result.body}</Typography>
    </>
  );
}
