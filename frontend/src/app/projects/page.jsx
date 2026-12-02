import { Suspense } from "react";
import Alert from "@mui/material/Alert";
import Skeleton from "@mui/material/Skeleton";
import { AppShell } from "@/components/app-shell";
import { MigrationNotice } from "@/components/migration-notice";
import { ProjectManager } from "@/components/project-manager";
import { api, isApiError, isNetworkError } from "@/lib/api";

export const metadata = { title: "Projects" };

export default function ProjectsPage() {
  return (
    <AppShell active="projects" maxWidth={false}>
      <Suspense fallback={<Skeleton variant="rounded" height={360} />}>
        <Projects />
      </Suspense>
    </AppShell>
  );
}

async function Projects() {
  let data;
  let users = [];
  try {
    data = await api("/api/projects");
    // The people for the Members dialog; only admins may load (and need) them.
    if (data.canEdit) users = (await api("/api/users")).items;
  } catch (error) {
    if (isApiError(error) && error.code === "migration_required") return <MigrationNotice />;
    if (isApiError(error) && error.status === 403) {
      return <Alert severity="warning">Your account does not have access to the projects.</Alert>;
    }
    if (isApiError(error) || isNetworkError(error)) {
      return <Alert severity="error">Could not load the projects. Make sure the backend is running.</Alert>;
    }
    throw error;
  }
  return (
    <ProjectManager
      projects={data.items}
      canEdit={Boolean(data.canEdit)}
      canRequest={Boolean(data.canRequest)}
      requests={data.requests ?? []}
      users={users}
    />
  );
}
