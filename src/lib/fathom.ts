const BASE_URL = "https://api.fathom.ai/external/v1";
const MAX_ATTEMPTS = 6;

// How one Fathom account authenticates. Built by services/connections.ts.
export type FathomAuth = {
  // Headers for the next request: an API key, or a (refreshed if needed) OAuth token.
  headers(): Promise<Record<string, string>>;
  // Called on a 401. Returns true if new credentials are ready and the call should be retried.
  onUnauthorized?(): Promise<boolean>;
  // Earliest time the next request may be sent (set from Fathom's rate-limit headers).
  notBefore?: number;
};

export class FathomError extends Error {
  constructor(public status: number) {
    super(`Fathom API responded ${status}`);
  }
}

export type FathomMeeting = {
  recording_id: number;
  title: string | null;
  meeting_title: string | null;
  meeting_type: string | null;
  url: string | null;
  share_url: string | null;
  meeting_url: string | null;
  created_at: string | null;
  scheduled_start_time: string | null;
  scheduled_end_time: string | null;
  recording_start_time: string | null;
  recording_end_time: string | null;
  transcript_language: string | null;
  recorded_by: { name: string | null; email: string | null } | null;
  calendar_invitees: unknown[] | null;
  default_summary: FathomSummary | null;
  transcript: unknown[] | null;
  action_items: unknown[] | null;
};

export type FathomSummary = { template_name: string | null; markdown_formatted: string | null };

type MeetingsPage = { items: FathomMeeting[]; next_cursor: string | null };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// GET with Fathom's rate limits respected: waits when the per-minute allowance
// is used up, and retries after a 429 instead of failing.
async function get<T>(auth: FathomAuth, path: string, params?: URLSearchParams): Promise<T> {
  let retriedAuth = false;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const wait = (auth.notBefore ?? 0) - Date.now();
    if (wait > 0) await sleep(wait);

    const res = await fetch(`${BASE_URL}${path}${params?.size ? `?${params}` : ""}`, {
      headers: await auth.headers(),
    });

    if (res.headers.get("ratelimit-remaining") === "0") {
      const reset = Number(res.headers.get("ratelimit-reset")) || 60;
      auth.notBefore = Date.now() + (reset + 1) * 1000;
    }

    if (res.status === 429) {
      const retryAfter = Number(res.headers.get("retry-after")) || 30;
      auth.notBefore = Date.now() + (retryAfter + 1) * 1000;
      continue;
    }
    if (res.status === 401 && !retriedAuth && auth.onUnauthorized) {
      retriedAuth = true;
      if (await auth.onUnauthorized()) continue;
    }
    if (!res.ok) throw new FathomError(res.status);
    return (await res.json()) as T;
  }
  throw new Error("Fathom API rate limit: gave up after several retries");
}

// One page of meetings, newest first.
// withContent adds summary and transcript; Fathom allows that for API keys only.
export function listMeetings(
  auth: FathomAuth,
  options: { cursor?: string; withContent?: boolean; createdAfter?: string } = {},
): Promise<MeetingsPage> {
  const params = new URLSearchParams({ include_action_items: "true" });
  if (options.withContent) {
    params.set("include_summary", "true");
    params.set("include_transcript", "true");
  }
  if (options.createdAfter) params.set("created_after", options.createdAfter);
  if (options.cursor) params.set("cursor", options.cursor);
  return get<MeetingsPage>(auth, "/meetings", params);
}

// Fathom answers these for recordings that have no content (or that this
// account may not read). They mean "nothing to fetch", not a failed sync.
const NO_CONTENT_STATUSES = [403, 404, 422];

async function getOptional<T>(auth: FathomAuth, path: string): Promise<T | null> {
  try {
    return await get<T>(auth, path);
  } catch (err) {
    if (err instanceof FathomError && NO_CONTENT_STATUSES.includes(err.status)) return null;
    throw err;
  }
}

export async function getTranscript(auth: FathomAuth, recordingId: number): Promise<unknown[] | null> {
  const body = await getOptional<{ transcript: unknown[] | null }>(auth, `/recordings/${recordingId}/transcript`);
  return body?.transcript ?? null;
}

export async function getSummary(auth: FathomAuth, recordingId: number): Promise<FathomSummary | null> {
  const body = await getOptional<{ summary: FathomSummary | null }>(auth, `/recordings/${recordingId}/summary`);
  return body?.summary ?? null;
}
