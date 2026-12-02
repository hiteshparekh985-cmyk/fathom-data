import Box from "@mui/material/Box";
import Skeleton from "@mui/material/Skeleton";

// Grey placeholder in the shape of a recording page (title, video, details),
// shown while it loads. Used by the page itself and by its loading.jsx.
export function RecordingSkeleton() {
  return (
    <>
      <Skeleton variant="text" width="55%" height={44} />
      <Skeleton variant="text" width={220} sx={{ mb: 3.5 }} />
      <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "minmax(0, 1fr) 320px" } }}>
        <Skeleton variant="rounded" height={480} sx={{ borderRadius: 1.5 }} />
        <Skeleton variant="rounded" height={260} sx={{ borderRadius: 1.5 }} />
      </Box>
    </>
  );
}
