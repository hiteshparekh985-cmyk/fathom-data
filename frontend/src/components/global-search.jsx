"use client";

import { useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import InputAdornment from "@mui/material/InputAdornment";
import TextField from "@mui/material/TextField";
import SearchIcon from "@mui/icons-material/Search";

const SEARCH_DELAY_MS = 500;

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

  // The URL wins when it changes elsewhere (Clear, another page, back button).
  if (seen.pathname !== pathname || seen.urlValue !== urlValue) {
    setSeen({ pathname, urlValue });
    setValue(searchable ? urlValue : "");
  }

  const apply = (text) => {
    clearTimeout(typing.current);
    const query = new URLSearchParams(searchable ? params : undefined);
    if (text.trim()) query.set("q", text.trim().slice(0, 100));
    else query.delete("q");
    query.delete("page"); // a new search starts on its first page
    const target = searchable ? pathname : "/dashboard";
    if (!searchable && !text.trim()) return;
    const qs = query.toString();
    router.replace(qs ? `${target}?${qs}` : target, { scroll: false });
  };

  return (
    <TextField
      size="small"
      value={value}
      placeholder={PAGES[pathname] ?? PAGES["/dashboard"]}
      onChange={(event) => {
        const text = event.target.value;
        setValue(text);
        clearTimeout(typing.current);
        typing.current = setTimeout(() => apply(text), SEARCH_DELAY_MS);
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
        },
      }}
    />
  );
}
