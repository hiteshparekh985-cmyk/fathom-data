"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Reloads the page's data every few seconds while it is mounted, for a
// limited time. Rendered only while something is still being prepared.
export function AutoRefresh({ everyMs = 8000, times = 45 }) {
  const router = useRouter();

  useEffect(() => {
    let left = times;
    const timer = setInterval(() => {
      left -= 1;
      router.refresh();
      if (left <= 0) clearInterval(timer);
    }, everyMs);
    return () => clearInterval(timer);
  }, [router, everyMs, times]);

  return null;
}
