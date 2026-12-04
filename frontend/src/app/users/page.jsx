import { Suspense } from "react";
import Alert from "@mui/material/Alert";
import Skeleton from "@mui/material/Skeleton";
import { AppShell } from "@/components/app-shell";
import { UserManager } from "@/components/user-manager";
import { api, isApiError, isNetworkError } from "@/lib/api";

export const metadata = { title: "Users" };

export default function UsersPage() {
  return (
    <AppShell active="users" maxWidth={false}>
      <Suspense fallback={<Skeleton variant="rounded" height={420} />}>
        <Users />
      </Suspense>
    </AppShell>
  );
}

async function Users() {
  let data;
  try {
    data = await api("/api/admin/users");
  } catch (error) {
    if (isApiError(error) && (error.code === "admin_only" || error.status === 403)) {
      return <Alert severity="warning">Only admins can view this page.</Alert>;
    }
    if (isApiError(error) || isNetworkError(error)) {
      return <Alert severity="error">Could not load the users. Make sure the backend is running.</Alert>;
    }
    throw error;
  }
  return <UserManager users={data.items} meId={data.me} />;
}
