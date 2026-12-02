"use client";

import NextLink, { useLinkStatus } from "next/link";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import CircularProgress from "@mui/material/CircularProgress";

// One entry of the navigation bar. `icon` is an already rendered icon.
// The current section sits in a tinted pill.
export function NavItem({ href, label, icon, selected }) {
  return (
    <ButtonBase
      component={NextLink}
      href={href}
      aria-current={selected ? "page" : undefined}
      sx={{
        gap: 1,
        height: 36,
        px: { xs: 1.25, sm: 1.75 },
        borderRadius: 999,
        fontSize: 14,
        fontWeight: selected ? 600 : 500,
        whiteSpace: "nowrap",
        color: selected ? "primary.main" : "text.secondary",
        bgcolor: selected ? "rgba(var(--mui-palette-primary-mainChannel) / 0.12)" : "transparent",
        transition: "color 140ms, background-color 140ms, transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)",
        "&:hover": selected ? undefined : { color: "text.primary", bgcolor: "rgba(118, 118, 128, 0.12)" },
        "&:active": { transform: "scale(0.96)" },
        "@media (prefers-reduced-motion: reduce)": { transition: "none", "&:active": { transform: "none" } },
        "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
      }}
    >
      <NavIcon icon={icon} />
      {/* On phones only the current section shows its name, to fit the bar. */}
      <Box component="span" sx={{ display: { xs: selected ? "inline" : "none", sm: "inline" } }}>
        {label}
      </Box>
    </ButtonBase>
  );
}

// The icon, or a small spinner of the same size while the page is loading.
function NavIcon({ icon }) {
  const { pending } = useLinkStatus();
  return (
    <Box component="span" sx={{ width: 19, height: 19, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
      {pending ? <CircularProgress size={15} thickness={5} color="inherit" /> : icon}
    </Box>
  );
}
