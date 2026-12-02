"use client";

import { PagerLink } from "./pager-link";
import Box from "@mui/material/Box";
import Pagination from "@mui/material/Pagination";
import PaginationItem from "@mui/material/PaginationItem";
import Typography from "@mui/material/Typography";

// Page numbers under a list. Every number is a real link, so pages can be
// opened in a new tab and the browser's back button works.
// `query` is the current filters as a query string, without the page.
export function Pager({ page, pageCount, total, pageSize, basePath, query }) {
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  const href = (target) => {
    const params = new URLSearchParams(query);
    if (target > 1) params.set("page", String(target));
    const text = params.toString();
    return text ? `${basePath}?${text}` : basePath;
  };

  return (
    <Box
      component="nav"
      aria-label="Pages"
      sx={{
        mt: 5,
        pt: 2.5,
        borderTop: 1,
        borderColor: "divider",
        display: "flex",
        flexDirection: { xs: "column", sm: "row" },
        alignItems: "center",
        justifyContent: "space-between",
        gap: 2,
      }}
    >
      <Typography color="textSecondary" sx={{ fontSize: 14 }}>
        Showing{" "}
        <Box component="span" sx={{ fontWeight: 600, color: "text.primary" }}>
          {first.toLocaleString("en")}–{last.toLocaleString("en")}
        </Box>{" "}
        of{" "}
        <Box component="span" sx={{ fontWeight: 600, color: "text.primary" }}>
          {total.toLocaleString("en")}
        </Box>
      </Typography>

      <Pagination
        page={page}
        count={pageCount}
        shape="rounded"
        color="primary"
        siblingCount={1}
        boundaryCount={1}
        renderItem={(item) =>
          // Disabled arrows and the "…" gaps are not links.
          item.page && !item.disabled && item.type !== "start-ellipsis" && item.type !== "end-ellipsis" ? (
            <PaginationItem component={PagerLink} href={href(item.page)} {...item} />
          ) : (
            <PaginationItem {...item} />
          )
        }
        sx={{
          "& .MuiPaginationItem-root": { fontWeight: 500, fontVariantNumeric: "tabular-nums" },
          "& .MuiPaginationItem-root:not(.Mui-selected):not(.MuiPaginationItem-ellipsis)": {
            bgcolor: "background.paper",
            border: 1,
            borderColor: "divider",
          },
          "& .Mui-selected": { fontWeight: 700 },
        }}
      />
    </Box>
  );
}
