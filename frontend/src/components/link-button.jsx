"use client";

import NextLink from "next/link";
import Button from "@mui/material/Button";

// MUI button that navigates with the Next.js router.
export function LinkButton(props) {
  return <Button component={NextLink} {...props} />;
}
