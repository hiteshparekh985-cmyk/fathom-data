import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import { Brand } from "./brand";

// Centered card for pages seen by people who are not logged in to the app.
export function PublicCard({ children }) {
  return (
    <Box
      component="main"
      sx={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", p: 2, bgcolor: "background.default" }}
    >
      <Paper variant="outlined" sx={{ width: "100%", maxWidth: 480, p: { xs: 3, sm: 5 } }}>
        <Box sx={{ mb: 3 }}>
          <Brand />
        </Box>
        {children}
      </Paper>
    </Box>
  );
}
