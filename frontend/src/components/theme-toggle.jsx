"use client";

import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import { useColorScheme } from "@mui/material/styles";
import DarkModeOutlinedIcon from "@mui/icons-material/DarkModeOutlined";
import LightModeOutlinedIcon from "@mui/icons-material/LightModeOutlined";

export function ThemeToggle() {
  const { mode, systemMode, setMode } = useColorScheme();
  // mode is unknown until the page loads in the browser; keep the space.
  if (!mode) return <IconButton disabled sx={{ width: 36, height: 36 }} />;

  const dark = (mode === "system" ? systemMode : mode) === "dark";
  const label = dark ? "Switch to light theme" : "Switch to dark theme";

  return (
    <Tooltip title={label}>
      <IconButton aria-label={label} onClick={() => setMode(dark ? "light" : "dark")} sx={{ width: 36, height: 36 }}>
        {dark ? <LightModeOutlinedIcon fontSize="small" /> : <DarkModeOutlinedIcon fontSize="small" />}
      </IconButton>
    </Tooltip>
  );
}
