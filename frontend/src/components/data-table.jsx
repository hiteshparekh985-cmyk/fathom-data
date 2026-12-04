import Paper from "@mui/material/Paper";
import Table from "@mui/material/Table";
import TableContainer from "@mui/material/TableContainer";

// A soft tinted background in one palette color.
const tint = (color, alpha) => `rgba(var(--mui-palette-${color}-mainChannel) / ${alpha})`;
const line = (alpha) => `1px solid rgba(var(--mui-palette-text-primaryChannel) / ${alpha})`;

// The look shared by every table in the app: a rounded card, a calm header
// row that stays in view, roomy rows with faint lines, soft status pills.
const TABLE = {
  "& th": {
    bgcolor: "background.paper",
    backgroundImage: "linear-gradient(rgba(var(--mui-palette-text-primaryChannel) / 0.03), rgba(var(--mui-palette-text-primaryChannel) / 0.03))",
    height: 48,
    py: 0,
    px: 2.5,
    fontSize: 13.5,
    fontWeight: 700,
    color: "rgba(var(--mui-palette-text-primaryChannel) / 0.78)",
    whiteSpace: "nowrap",
    borderBottom: line(0.1),
  },
  "& td": {
    height: 64,
    py: 1.25,
    px: 2.5,
    fontSize: 14,
    fontVariantNumeric: "tabular-nums",
    borderBottom: line(0.06),
  },
  "& tbody tr:last-of-type > td": { borderBottom: 0 },
  "& tbody tr.MuiTableRow-hover": { transition: "background-color 120ms" },
  "& tbody tr.MuiTableRow-hover:hover": { bgcolor: "rgba(var(--mui-palette-text-primaryChannel) / 0.04)" },

  // Small badges (status, type, role): soft filled pills, no outline.
  "& td .MuiChip-sizeSmall": { height: 24, borderRadius: 999, fontSize: 12, fontWeight: 600, px: 0.25 },
  "& td .MuiChip-sizeSmall.MuiChip-outlined": { border: 0, bgcolor: "rgba(var(--mui-palette-text-primaryChannel) / 0.08)" },
  ...Object.fromEntries(
    ["primary", "secondary", "success", "warning", "error", "info"].map((color) => [
      `& td .MuiChip-sizeSmall.MuiChip-outlined.MuiChip-color${color[0].toUpperCase()}${color.slice(1)}`,
      { bgcolor: tint(color, 0.14) },
    ]),
  ),

  // Row actions: quiet icons that light up on hover.
  "& td .MuiIconButton-root": { borderRadius: "8px", color: "text.secondary", "&:hover": { color: "text.primary" } },
  "& td .MuiIconButton-colorError": { color: "error.main", "&:hover": { color: "error.main", bgcolor: tint("error", 0.1) } },
};

// Usage: <DataTable minWidth={720} maxHeight="calc(100dvh - 120px)">
//   <TableHead>...</TableHead><TableBody>...</TableBody></DataTable>
// maxHeight: the rows scroll inside the box and the header stays in view.
// containerRef reaches the scrolling box; sx adds to the table's own styles.
// footer: shown under the rows, inside the scrolling box (e.g. "load more").
export function DataTable({ children, minWidth = 640, maxHeight, containerRef, footer, sx, ...tableProps }) {
  return (
    <Paper variant="outlined" sx={{ borderRadius: "14px", overflow: "hidden", bgcolor: "background.paper", borderColor: "rgba(var(--mui-palette-text-primaryChannel) / 0.1)" }}>
      <TableContainer ref={containerRef} sx={{ maxHeight }}>
        <Table stickyHeader {...tableProps} sx={{ minWidth, ...TABLE, ...sx }}>
          {children}
        </Table>
        {footer}
      </TableContainer>
    </Paper>
  );
}
