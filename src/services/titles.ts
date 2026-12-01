import { env } from "../config/env.js";
import type { Connection } from "./connections.js";

// Fathom gives unscheduled calls a placeholder title such as
// "Impromptu Google Meet Meeting", which says nothing about the call.
const PLACEHOLDER = /^impromptu\b/i;
const MAX_NAMES = 2;

type Titled = {
  title: string | null;
  recorded_by_name: string | null;
  speakers?: unknown;
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// "Us", as opposed to whoever the call was with: the people behind the
// connected Fathom accounts, plus the team listed in TEAM_MEMBERS.
export function ownNames(connections: Connection[]): string[] {
  const owners = connections.map((c) => c.fathom_user_name).filter((name): name is string => Boolean(name));
  return [...owners, ...env.TEAM_MEMBERS];
}

// A title that tells calls apart. Recordings with a real title keep it.
// Placeholder titles become the names of the other people on the call
// ("Arnar Kristjansson", "A & B", "A, B +2"). Returns null when there is
// nothing better than the original title (for example before the transcript,
// which is where the speakers come from, has been fetched).
export function displayTitle(recording: Titled, own: string[]): string | null {
  if (!recording.title || !PLACEHOLDER.test(recording.title)) return null;

  const speakers = Array.isArray(recording.speakers)
    ? recording.speakers.filter((name): name is string => typeof name === "string" && name.trim() !== "")
    : [];
  const ours = [...own, recording.recorded_by_name ?? ""].filter(Boolean);
  const guests = speakers.filter((name) => !ours.some((mine) => same(mine, name)));
  // A call between team members only: name it after them rather than leave the placeholder.
  const others =
    guests.length > 0 ? guests : speakers.filter((name) => !same(name, recording.recorded_by_name ?? ""));
  if (others.length === 0) return null;

  if (others.length <= MAX_NAMES) return others.join(" & ");
  return `${others.slice(0, MAX_NAMES).join(", ")} +${others.length - MAX_NAMES}`;
}

// Adds display_title to a recording row. The original title is kept as it is.
export function withDisplayTitle<T extends Titled>(recording: T, own: string[]): T & { display_title: string | null } {
  return { ...recording, display_title: displayTitle(recording, own) };
}
