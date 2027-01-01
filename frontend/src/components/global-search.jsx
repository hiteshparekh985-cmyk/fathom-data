"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import CircularProgress from "@mui/material/CircularProgress";
import InputAdornment from "@mui/material/InputAdornment";
import TextField from "@mui/material/TextField";
import SearchIcon from "@mui/icons-material/Search";

// The server search waits until typing pauses this long.
const SEARCH_DELAY_MS = 300;
// These pages filter in the browser: no server trip needed.
const INSTANT = ["/projects", "/users"];

// Pages that read `?q=` from the URL, and what their search looks through.
const PAGES = {
  "/dashboard": "Search recordings by title or people",
  "/projects": "Search projects or clients",
  "/users": "Search users by name or email",
};

// One search box for the whole app, in the top bar. It writes the text into
// the URL as `?q=` (keeping the page's other filters) and the page filters by
// it. On a page without search it opens the recordings with that search.
export function GlobalSearch() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const urlValue = params.get("q") ?? "";
  const searchable = pathname in PAGES;
  const [value, setValue] = useState(searchable ? urlValue : "");
  const [seen, setSeen] = useState({ pathname, urlValue });
  const typing = useRef(null);
  const [pending, startTransition] = useTransition();
  // The text this box last searched for.
  const [sent, setSent] = useState(urlValue);

  // The URL wins when it changes elsewhere (Clear, another page, back button).
  if (seen.pathname !== pathname || seen.urlValue !== urlValue) {
    setSeen({ pathname, urlValue });
    // Our own earlier search arriving must not overwrite newer typing.
    if (seen.pathname !== pathname || urlValue !== sent) {
      setValue(searchable ? urlValue : "");
      setSent(urlValue);
    }
  }

  // "/" jumps to the search box.
  const input = useRef(null);
  useEffect(() => {
    const focusSearch = (event) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      // Not while typing somewhere, or with a menu or dialog open.
      if (event.target.closest?.("input, textarea, [contenteditable], .MuiModal-root")) return;
      event.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  const apply = (text) => {
    clearTimeout(typing.current);
    const query = new URLSearchParams(searchable ? params : undefined);
    if (text.trim()) query.set("q", text.trim().slice(0, 100));
    else query.delete("q");
    query.delete("page"); // a new search starts on its first page
    const target = searchable ? pathname : "/dashboard";
    if (!searchable && !text.trim()) return;
    const qs = query.toString();
    setSent(text.trim().slice(0, 100));
    const url = qs ? `${target}?${qs}` : target;
    // Next.js picks this up in useSearchParams without asking the server.
    if (INSTANT.includes(pathname)) window.history.replaceState(null, "", url);
    else startTransition(() => router.replace(url, { scroll: false }));
  };

  return (
    <TextField
      size="small"
      inputRef={input}
      value={value}
      placeholder={PAGES[pathname] ?? PAGES["/dashboard"]}
      onChange={(event) => {
        const text = event.target.value;
        setValue(text);
        clearTimeout(typing.current);
        if (INSTANT.includes(pathname)) apply(text);
        else typing.current = setTimeout(() => apply(text), SEARCH_DELAY_MS);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") apply(value);
      }}
      sx={{ width: "100%", maxWidth: 520 }}
      slotProps={{
        htmlInput: { "aria-label": "Search", maxLength: 100 },
        input: {
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon fontSize="small" />
            </InputAdornment>
          ),
          endAdornment: pending && <CircularProgress size={16} aria-label="Searching" />,
        },
      }}
    />
  );
}
