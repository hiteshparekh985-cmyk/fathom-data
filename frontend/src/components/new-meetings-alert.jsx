"use client";

import { useEffect, useRef, useState } from "react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import IconButton from "@mui/material/IconButton";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import GraphicEqRoundedIcon from "@mui/icons-material/GraphicEqRounded";
import { getNewMeetings } from "@/app/actions/recordings";

const POLL_MS = 20000;
// How long a notification stays before it leaves by itself.
const SHOW_MS = 2000;

const nameOf = (account) => account.email ?? account.name ?? account.label ?? "Fathom account";

// Adds what just arrived to what is already announced, per Fathom account.
function merge(groups, incoming) {
  const merged = groups.map((group) => ({ ...group, items: [...group.items] }));
  for (const group of incoming) {
    const existing = merged.find((candidate) => candidate.account.id === group.account.id);
    if (!existing) {
      merged.push({ ...group, items: [...group.items] });
      continue;
    }
    existing.count += group.count;
    const known = new Set(existing.items.map((item) => item.recording_id));
    existing.items = [...group.items.filter((item) => !known.has(item.recording_id)), ...existing.items].slice(0, 5);
  }
  return merged;
}

// Watches for meetings that reach the app while this page is open and
// announces them the way a phone does: one floating notification per Fathom
// account, with how many meetings arrived and their titles. It leaves by
// itself after a moment (it waits while the pointer or keyboard is on it), and
// the list underneath is refreshed, so the new meetings are already there.
export function NewMeetingsAlert() {
  const router = useRouter();
  const [groups, setGroups] = useState([]);
  // Pointer or keyboard is on a notification: keep it until they leave.
  const [held, setHeld] = useState(false);
  // The backend's clock at the last check; only later arrivals are announced.
  const since = useRef(null);

  useEffect(() => {
    let stopped = false;
    const check = async () => {
      // No point asking while the tab is in the background.
      if (document.visibilityState !== "visible") return;
      const result = await getNewMeetings(since.current);
      if (stopped || !result) return;
      since.current = result.now;
      if (result.groups.length === 0) return;
      setGroups((current) => merge(current, result.groups));
      // Bring the new meetings into the list right away.
      router.refresh();
    };
    check();
    const timer = setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router]);

  useEffect(() => {
    if (groups.length === 0 || held) return;
    const timer = setTimeout(() => setGroups([]), SHOW_MS);
    return () => clearTimeout(timer);
  }, [groups, held]);

  if (groups.length === 0) return null;

  const dismiss = (id) => setGroups((current) => current.filter((group) => group.account.id !== id));
  const show = () => {
    setGroups([]);
    router.refresh();
  };

  return (
    <Box
      role="status"
      data-new-meetings
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      sx={{
        position: "fixed",
        top: 76,
        right: { xs: 12, sm: 24 },
        zIndex: (theme) => theme.zIndex.snackbar,
        width: "min(380px, calc(100vw - 24px))",
        display: "flex",
        flexDirection: "column",
        gap: 1,
        // The stack itself lets clicks through; only the notifications take them.
        pointerEvents: "none",
      }}
    >
      {groups.map((group) => (
        <Box
          key={group.account.id}
          sx={{
            pointerEvents: "auto",
            position: "relative",
            display: "flex",
            gap: 1.5,
            p: 1.75,
            pr: 1.5,
            borderRadius: "22px",
            // Frosted glass, like a phone's notification.
            bgcolor: "rgba(var(--mui-palette-background-paperChannel) / 0.78)",
            backdropFilter: "blur(28px) saturate(180%)",
            WebkitBackdropFilter: "blur(28px) saturate(180%)",
            border: "1px solid rgba(var(--mui-palette-text-primaryChannel) / 0.08)",
            boxShadow: "0 12px 36px rgba(15, 23, 42, 0.18), 0 2px 6px rgba(15, 23, 42, 0.08)",
            animation: "new-meeting-in 420ms cubic-bezier(0.2, 0.9, 0.3, 1.15)",
            "@keyframes new-meeting-in": {
              from: { opacity: 0, transform: "translateX(32px) scale(0.96)" },
              to: { opacity: 1, transform: "none" },
            },
            "@media (prefers-reduced-motion: reduce)": { animation: "none" },
            "&:hover .dismiss, &:focus-within .dismiss": { opacity: 1 },
          }}
        >
          <Box
            aria-hidden="true"
            sx={{
              flexShrink: 0,
              width: 40,
              height: 40,
              mt: 0.25,
              borderRadius: "10px",
              display: "grid",
              placeItems: "center",
              color: "#fff",
              background: "linear-gradient(160deg, #14b8a6, #0f766e)",
              boxShadow: "inset 0 1px 0 rgba(255,255,255,0.25)",
            }}
          >
            <GraphicEqRoundedIcon sx={{ fontSize: 22 }} />
          </Box>

          <Box sx={{ minWidth: 0, flexGrow: 1 }}>
            <Box sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
              <Typography noWrap sx={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3, flexGrow: 1, minWidth: 0 }}>
                {group.count === 1 ? "New meeting" : `${group.count} new meetings`}
              </Typography>
              <Typography color="textSecondary" sx={{ fontSize: 13, flexShrink: 0, mr: 3.5 }}>
                now
              </Typography>
            </Box>
            <Typography noWrap color="textSecondary" sx={{ fontSize: 13, lineHeight: 1.35 }}>
              {nameOf(group.account)}
            </Typography>

            <Box sx={{ mt: 0.5 }}>
              {group.items.map((item) => (
                <Link
                  key={item.recording_id}
                  component={NextLink}
                  href={`/recordings/${item.recording_id}`}
                  underline="hover"
                  color="textPrimary"
                  noWrap
                  sx={{ display: "block", fontSize: 15, lineHeight: 1.4 }}
                >
                  {item.title || "Untitled recording"}
                </Link>
              ))}
              {group.count > group.items.length && (
                <Typography color="textSecondary" sx={{ fontSize: 13 }}>
                  and {group.count - group.items.length} more
                </Typography>
              )}
            </Box>

            <ButtonBase
              onClick={show}
              sx={{
                mt: 1,
                px: 1.5,
                py: 0.5,
                fontSize: 13,
                fontWeight: 600,
                borderRadius: 999,
                color: "primary.main",
                bgcolor: "rgba(var(--mui-palette-primary-mainChannel) / 0.12)",
                "&:hover": { bgcolor: "rgba(var(--mui-palette-primary-mainChannel) / 0.2)" },
                "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
              }}
            >
              Show in list
            </ButtonBase>
          </Box>

          <IconButton
            className="dismiss"
            size="small"
            aria-label={`Dismiss notification for ${nameOf(group.account)}`}
            onClick={() => dismiss(group.account.id)}
            sx={{
              position: "absolute",
              top: 8,
              right: 8,
              width: 24,
              height: 24,
              // Always there on touch screens; on a mouse it appears on hover.
              opacity: { xs: 1, md: 0 },
              transition: "opacity 140ms",
              bgcolor: "rgba(var(--mui-palette-text-primaryChannel) / 0.08)",
              "&:hover": { bgcolor: "rgba(var(--mui-palette-text-primaryChannel) / 0.16)" },
            }}
          >
            <CloseRoundedIcon sx={{ fontSize: 15 }} />
          </IconButton>
        </Box>
      ))}
    </Box>
  );
}
