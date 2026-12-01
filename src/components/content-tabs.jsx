"use client";

import { useEffect, useState } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import CheckIcon from "@mui/icons-material/Check";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DownloadRoundedIcon from "@mui/icons-material/DownloadRounded";

// Puts text on the clipboard. Returns false when the browser refuses.
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers, or a page not served over HTTPS.
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const done = document.execCommand("copy");
    area.remove();
    return done;
  }
}

// Saves text as a .txt file through the browser's own download.
function download(name, text) {
  // The byte-order mark makes Windows Notepad read names and accents correctly.
  const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Tabbed card. tabs: [{ key, label, content, copyText?, download? }], where
// content is already rendered. A tab with copyText gets a button that copies
// all of it; one with download: { name, text } gets a button that saves that
// text as a file.
export function ContentTabs({ tabs }) {
  const [current, setCurrent] = useState(tabs[0]?.key);
  // "", "copied" or "failed": the result of the last copy, shown briefly.
  const [copied, setCopied] = useState("");
  const active = tabs.find((tab) => tab.key === current) ?? tabs[0];

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(""), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <Paper variant="outlined" sx={{ borderRadius: 1.5, overflow: "hidden", minWidth: 0 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, px: { xs: 2, sm: 3 }, pt: 2 }}>
        <Tabs
          value={active.key}
          onChange={(_event, value) => {
            setCurrent(value);
            setCopied("");
          }}
          variant="scrollable"
          scrollButtons="auto"
          sx={{
            minWidth: 0,
            minHeight: 36,
            p: "3px",
            borderRadius: "11px",
            bgcolor: "rgba(118, 118, 128, 0.12)",
            // The selected segment is a raised white tile that slides between the labels.
            "& .MuiTabs-indicator": {
              top: 0,
              bottom: 0,
              height: "auto",
              borderRadius: "8px",
              bgcolor: "background.paper",
              boxShadow: "0 1px 3px rgba(0, 0, 0, 0.14), 0 1px 1px rgba(0, 0, 0, 0.04)",
              transition: "left 260ms cubic-bezier(0.2, 0.8, 0.2, 1), width 260ms cubic-bezier(0.2, 0.8, 0.2, 1)",
              "@media (prefers-reduced-motion: reduce)": { transition: "none" },
            },
          }}
        >
          {tabs.map((tab) => (
            <Tab
              key={tab.key}
              value={tab.key}
              label={tab.label}
              id={`tab-${tab.key}`}
              aria-controls={`panel-${tab.key}`}
              sx={{
                zIndex: 1,
                textTransform: "none",
                fontWeight: 600,
                fontSize: 13.5,
                minHeight: 30,
                minWidth: 96,
                px: 2,
                py: 0,
                borderRadius: "8px",
                color: "text.secondary",
                "&.Mui-selected": { color: "text.primary" },
                "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: -2 },
              }}
            />
          ))}
        </Tabs>
        {active.download && (
          <Button
            size="small"
            variant="outlined"
            color="inherit"
            startIcon={<DownloadRoundedIcon />}
            onClick={() => download(active.download.name, active.download.text)}
            sx={{ flexShrink: 0, ml: "auto", color: "text.secondary" }}
          >
            Download TXT
          </Button>
        )}
        {active.copyText && (
          <Button
            size="small"
            variant="outlined"
            color={copied === "failed" ? "error" : "inherit"}
            startIcon={copied === "copied" ? <CheckIcon /> : <ContentCopyIcon />}
            onClick={async () => setCopied((await copy(active.copyText)) ? "copied" : "failed")}
            sx={{ flexShrink: 0, ml: active.download ? 0 : "auto", color: copied === "failed" ? undefined : "text.secondary" }}
          >
            <span role="status">{copied === "copied" ? "Copied" : copied === "failed" ? "Could not copy" : "Copy"}</span>
          </Button>
        )}
      </Box>
      <Box role="tabpanel" id={`panel-${active.key}`} aria-labelledby={`tab-${active.key}`} sx={{ p: { xs: 2.5, sm: 3.5 } }}>
        {active.content}
      </Box>
    </Paper>
  );
}
