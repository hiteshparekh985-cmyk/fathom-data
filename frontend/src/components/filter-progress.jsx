"use client";

import { useFormStatus } from "react-dom";
import LinearProgress from "@mui/material/LinearProgress";

// Thin bar along the bottom of the filter bar while new results load.
// `loading` shows it too for a change that does not submit the form (Clear).
export function FilterProgress({ loading = false }) {
  const { pending } = useFormStatus();
  if (!pending && !loading) return null;
  return <LinearProgress sx={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 2 }} />;
}
