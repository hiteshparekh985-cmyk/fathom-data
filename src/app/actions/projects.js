"use server";

import { api, isApiError, isNetworkError } from "@/lib/api";

// All return { ok: true } (plus data) or { error: "..." } for the page to show.

function failure(error, fallback) {
  if (isApiError(error) && error.code === "duplicate_name") return { error: "A project with this name already exists." };
  if (isApiError(error) && error.code === "migration_required") return { error: "Run the projects migration in Supabase first." };
  if (isApiError(error) || isNetworkError(error)) return { error: fallback };
  throw error;
}

// id null = new project. clients: [{ name, aliases: [] }]
export async function saveProject(id, name, clients) {
  try {
    const path = id ? `/api/projects/${encodeURIComponent(id)}` : "/api/projects";
    await api(path, { method: id ? "PUT" : "POST", body: JSON.stringify({ name, clients }) });
    return { ok: true };
  } catch (error) {
    return failure(error, "Could not save the project. Please try again.");
  }
}

export async function deleteProject(id) {
  try {
    await api(`/api/projects/${encodeURIComponent(id)}`, { method: "DELETE" });
    return { ok: true };
  } catch (error) {
    return failure(error, "Could not delete the project. Please try again.");
  }
}

// Sets a recording's project by hand. projectId null hands it back to
// automatic matching.
export async function setRecordingProject(recordingId, projectId) {
  try {
    await api(`/api/recordings/${encodeURIComponent(recordingId)}/project`, {
      method: "PUT",
      body: JSON.stringify({ project_id: projectId }),
    });
    return { ok: true };
  } catch (error) {
    return failure(error, "Could not change the project. Please try again.");
  }
}

// format: "csv" or "tsv"; text: the file's contents.
export async function importProjects(format, text) {
  try {
    return { ok: true, result: await api("/api/projects/import", { method: "POST", body: JSON.stringify({ format, text }) }) };
  } catch (error) {
    return failure(error, "Could not import the file. Please check it and try again.");
  }
}
