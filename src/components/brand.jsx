import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";

// Change the product name here; it is used on every page.
export const APP_NAME = "Fathom Data";

// compact: on phones show only the mark, to leave room for the navigation.
export function Brand({ onDark = false, compact = false }) {
  return (
    <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1.25 }}>
      <Box
        aria-hidden="true"
        sx={{
          width: 32,
          height: 32,
          borderRadius: "9px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#fff",
          background: onDark
            ? "linear-gradient(145deg, rgba(94,234,212,0.35), rgba(15,118,110,0.55))"
            : "linear-gradient(145deg, #14958b, #0b5d57)",
          boxShadow: onDark ? "inset 0 0 0 1px rgba(255,255,255,0.22)" : "0 1px 2px rgba(11,93,87,0.35)",
        }}
      >
        {/* Sound-level bars: recorded conversations. */}
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
          <path d="M3 6.5v3M6.33 4v8M9.67 5.5v5M13 7v2" />
        </svg>
      </Box>
      <Typography
        sx={{
          display: compact ? { xs: "none", sm: "block" } : "block",
          fontSize: 16,
          fontWeight: 700,
          letterSpacing: "-0.015em",
          whiteSpace: "nowrap",
          color: onDark ? "#fff" : "text.primary",
        }}
      >
        {APP_NAME}
      </Typography>
    </Box>
  );
}
