"use client";

import { useEffect, useState } from "react";
import Box from "@mui/material/Box";
import { getUnmappedCount } from "@/app/actions/recordings";
import { MAPPED, UNDONE } from "@/lib/events";

// How many recordings still have no client, beside "Unmapped" in the sidebar.
export function UnmappedCount() {
  const [total, setTotal] = useState(0);

  useEffect(() => {
    const load = async () => {
      const result = await getUnmappedCount();
      if (result) setTotal(result.total);
    };
    const first = setTimeout(load, 0);
    // Syncs and other users change it too.
    const timer = setInterval(load, 60000);
    window.addEventListener(MAPPED, load);
    window.addEventListener(UNDONE, load);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener(MAPPED, load);
      window.removeEventListener(UNDONE, load);
    };
  }, []);

  if (total === 0) return null;
  return (
    <Box
      component="span"
      sx={{ ml: "auto", px: 1, borderRadius: 999, fontSize: 12, bgcolor: "action.selected", display: { xs: "none", md: "inline" } }}
    >
      {total.toLocaleString("en")}
    </Box>
  );
}
