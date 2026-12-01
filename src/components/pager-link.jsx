"use client";

import { forwardRef } from "react";
import NextLink, { useLinkStatus } from "next/link";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";

// Link for the page numbers: shows a small spinner in place of the clicked
// number until the new page is ready.
export const PagerLink = forwardRef(function PagerLink({ children, ...props }, ref) {
  return (
    <NextLink ref={ref} {...props}>
      <Pending>{children}</Pending>
    </NextLink>
  );
});

function Pending({ children }) {
  const { pending } = useLinkStatus();
  return (
    <>
      <span style={{ opacity: pending ? 0 : 1 }}>{children}</span>
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          opacity: pending ? 1 : 0,
          pointerEvents: "none",
        }}
      >
        <CircularProgress size={16} />
      </Box>
    </>
  );
}
