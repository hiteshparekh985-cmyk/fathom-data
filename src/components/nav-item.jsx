"use client";

import NextLink from "next/link";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";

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
      {icon}
      {/* On phones only the current section shows its name, to fit the bar. */}
      <Box component="span" sx={{ display: { xs: selected ? "inline" : "none", sm: "inline" } }}>
        {label}
      </Box>
    </ButtonBase>
  );
}
