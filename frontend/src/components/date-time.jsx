"use client";

const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

// Shows a timestamp in the visitor's own timezone. The server may be in a
// different timezone, so a mismatch during hydration is expected and allowed.
export function DateTime({ value }) {
  if (!value) return null;
  return (
    <time dateTime={value} suppressHydrationWarning>
      {formatter.format(new Date(value))}
    </time>
  );
}
