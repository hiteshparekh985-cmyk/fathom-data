"use server";

import { api, isApiError } from "@/lib/api";

// Both actions return the backend's sync status:
// { running, phase, currentAccount, synced, added, contentDone, contentTotal,
//   failedAccounts, startedAt, finishedAt, failed } or { unavailable: true }.
// The backend checks the user on every call, so these are safe to expose.

export async function startSync() {
  return call("/api/sync", { method: "POST" });
}

export async function getSyncStatus() {
  return call("/api/sync");
}

// Meetings that reached the app after `since` (the `now` of an earlier answer),
// grouped by Fathom account: { now, total, groups: [{ account, count, items }] }.
// null when the backend could not be asked; the caller simply tries again later.
export async function getNewMeetings(since) {
  const query = Number.isSafeInteger(since) && since > 0 ? `?since=${since}` : "";
  const result = await call(`/api/recordings/new${query}`);
  return result.unavailable ? null : result;
}

// Recent recordings without a project, for admins and managers:
// { total, items, projects }. null when the backend could not be asked.
export async function getUnsorted() {
  const result = await call("/api/recordings/unsorted");
  return result.unavailable ? null : result;
}

export async function getUnmappedCount() {
  const result = await call("/api/recordings/unmapped-count");
  return result.unavailable ? null : result;
}

async function call(path, init) {
  try {
    return await api(path, init);
  } catch (error) {
    if (isApiError(error) || error instanceof TypeError) return { unavailable: true };
    throw error;
  }
}
