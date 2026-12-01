"use client";

import { useFormStatus } from "react-dom";
import LinearProgress from "@mui/material/LinearProgress";

// Thin bar along the bottom of the filter bar while new results load.
export function FilterProgress() {
  const { pending } = useFormStatus();
  if (!pending) return null;
  return <LinearProgress sx={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 2 }} />;
}
