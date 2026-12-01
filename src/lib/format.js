// "45 min" / "1 h 20 min" between two ISO timestamps, or "" if either is missing.
export function formatDuration(start, end) {
  if (!start || !end) return "";
  const minutes = Math.round((new Date(end) - new Date(start)) / 60000);
  // Longer than a day is bad data from the source, not a real meeting length.
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 24 * 60) return "";
  if (minutes < 60) return `${Math.max(minutes, 1)} min`;
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${Math.floor(minutes / 60)} h`;
}
