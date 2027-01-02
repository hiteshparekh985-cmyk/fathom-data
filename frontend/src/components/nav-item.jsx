"use client";

import NextLink, { useLinkStatus } from "next/link";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import CircularProgress from "@mui/material/CircularProgress";
import Tooltip from "@mui/material/Tooltip";
import useMediaQuery from "@mui/material/useMediaQuery";

// One entry of the navigation sidebar. `icon` is an already rendered icon.
// The current section sits in a tinted row. Below md the sidebar is narrow:
// only the icon shows, and its name appears as a tooltip.
export function NavItem({ href, label, icon, selected, extra }) {
  const narrow = useMediaQuery((theme) => theme.breakpoints.down("md"));
  return (
    <Tooltip title={narrow ? label : ""} placement="right">
    <ButtonBase
      component={NextLink}
      href={href}
      aria-label={label}
      aria-current={selected ? "page" : undefined}
      sx={{
        gap: 1.5,
        height: 40,
        width: "100%",
        flexShrink: 0,
        justifyContent: { xs: "center", md: "flex-start" },
        px: { xs: 0, md: 1.5 },
        borderRadius: "10px",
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
      <Box component="span" sx={{ display: { xs: "none", md: "inline" } }}>
        {label}
      </Box>
      {extra}
    </ButtonBase>
    </Tooltip>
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
