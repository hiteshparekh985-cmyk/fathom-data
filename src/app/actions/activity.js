"use server";

import { api, isApiError, isNetworkError } from "@/lib/api";

// The next batch of activity rows, for the Activity page's "load more as you
// scroll". query: the page's filters as a query string (actor, action, from,
// to), exactly as the page itself sent them; the backend checks them and
// that the user is an admin. Returns { items, total, pageSize } or { error }.
export async function loadActivity(query, page) {
  const params = new URLSearchParams(typeof query === "string" ? query : "");
  params.set("page", String(Number.isSafeInteger(page) && page > 0 ? page : 1));
  try {
    const data = await api(`/api/activity?${params}`);
    return { items: data.items, total: data.total, pageSize: data.pageSize };
  } catch (error) {
    if (isApiError(error) || isNetworkError(error)) return { error: "Could not load more activity." };
    throw error;
  }
}
