"use server";

import { api, isApiError, isNetworkError } from "@/lib/api";

// All return { ok: true } (plus data) or { error: "..." } for the page to show.

function failure(error, fallback) {
  if (isApiError(error)) {
    if (error.code === "admin_only") return { error: "Only an admin can manage users." };
    if (error.code === "email_taken") return { error: "A user with this email already exists." };
    if (error.code === "user_not_found") return { error: "This user no longer exists. Reload the page." };
    if (error.code === "own_account") return { error: "You cannot remove your own admin access or delete your own account." };
    if (error.code === "last_admin") return { error: "There must be at least one admin." };
  }
  if (isApiError(error) || isNetworkError(error)) return { error: fallback };
  throw error;
}

// Returns { ok, user, password }. The password is shown once and never stored.
export async function addUser(email, name, role) {
  try {
    const result = await api("/api/admin/users", { method: "POST", body: JSON.stringify({ email, name, role }) });
    return { ok: true, user: result.user, password: result.password };
  } catch (error) {
    return failure(error, "Could not add the user. Please try again.");
  }
}

export async function saveUser(id, name, role) {
  try {
    await api(`/api/admin/users/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ name, role }) });
    return { ok: true };
  } catch (error) {
    return failure(error, "Could not save the user. Please try again.");
  }
}

export async function resetUserPassword(id) {
  try {
    const result = await api(`/api/admin/users/${encodeURIComponent(id)}/reset-password`, { method: "POST" });
    return { ok: true, password: result.password };
  } catch (error) {
    return failure(error, "Could not reset the password. Please try again.");
  }
}

export async function removeUser(id) {
  try {
    await api(`/api/admin/users/${encodeURIComponent(id)}`, { method: "DELETE" });
    return { ok: true };
  } catch (error) {
    return failure(error, "Could not delete the user. Please try again.");
  }
}
