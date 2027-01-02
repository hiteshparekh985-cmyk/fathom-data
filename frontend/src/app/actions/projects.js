"use server";

import { api, isApiError, isNetworkError } from "@/lib/api";

// All return { ok: true } (plus data) or { error: "..." } for the page to show.

function failure(error, fallback) {
  if (isApiError(error) && error.code === "duplicate_name") return { error: "This name is already used. Enter a different project name." };
  if (isApiError(error) && error.code === "admin_only") return { error: "Only an admin can change projects and clients." };
  if (isApiError(error) && error.code === "request_gone") {
    return { error: "This request was already decided, or its project was deleted. The page has been refreshed." };
  }
  if (isApiError(error) && error.code === "migration_required") return { error: "Run the projects migration in Supabase first." };
  if (isApiError(error) || isNetworkError(error)) return { error: fallback };
  throw error;
}

// id null = new project. clients: [{ name, aliases: [] }]
// For a manager the backend only stores a request: { ok: true, pending: true }.
export async function saveProject(id, name, clients) {
  try {
    const path = id ? `/api/projects/${encodeURIComponent(id)}` : "/api/projects";
    const result = await api(path, { method: id ? "PUT" : "POST", body: JSON.stringify({ name, clients }) });
    return { ok: true, pending: Boolean(result?.pending) };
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

// An admin approves or rejects a manager's request. decision: "approve" | "reject".
export async function decideProjectChange(requestId, decision) {
  try {
    await api(`/api/projects/changes/${encodeURIComponent(requestId)}/${decision === "approve" ? "approve" : "reject"}`, { method: "POST" });
    return { ok: true };
  } catch (error) {
    return failure(error, "Could not save the decision. Please try again.");
  }
}

// Makes userIds the project's members: the users who may see its recordings.
export async function saveMembers(projectId, userIds) {
  try {
    await api(`/api/projects/${encodeURIComponent(projectId)}/members`, {
      method: "PUT",
      body: JSON.stringify({ user_ids: userIds }),
    });
    return { ok: true };
  } catch (error) {
    if (isApiError(error) && error.code === "unknown_user") {
      return { error: "One of these people can no longer be added. Reload the page and try again." };
    }
    return failure(error, "Could not save the members. Please try again.");
  }
}

// Sets a recording's project by hand. projectId null hands it back to
// automatic matching. clientId (optional) is the client chosen with it.
export async function setRecordingProject(recordingId, projectId, clientId = null, noClient = false) {
  try {
    await api(`/api/recordings/${encodeURIComponent(recordingId)}/project`, {
      method: "PUT",
      body: JSON.stringify({ project_id: projectId, client_id: clientId, no_client: noClient }),
    });
    return { ok: true };
  } catch (error) {
    return failure(error, "Could not change the project. Please try again.");
  }
}

// format: "csv" or "tsv"; text: the file's contents.
// What importing the file would do, without saving anything.
export async function previewImport(format, text) {
  try {
    return { ok: true, preview: await api("/api/projects/import", { method: "POST", body: JSON.stringify({ format, text, preview: true }) }) };
  } catch (error) {
    return failure(error, "Could not read the file. Please check it and try again.");
  }
}

export async function importProjects(format, text) {
  try {
    return { ok: true, result: await api("/api/projects/import", { method: "POST", body: JSON.stringify({ format, text }) }) };
  } catch (error) {
    return failure(error, "Could not import the file. Please check it and try again.");
  }
}
