import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import { AppShell } from "@/components/app-shell";
import { ChangePasswordForm } from "@/components/change-password-form";

export const metadata = { title: "Change password" };

export default function ChangePasswordPage() {
  return (
    <AppShell maxWidth="sm">
      <Typography variant="h4" component="h1">
        Change password
      </Typography>
      <Typography color="textSecondary" sx={{ mb: 3 }}>
        Enter your current password, then choose a new one.
      </Typography>
      <Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: 1.5 }}>
        <ChangePasswordForm />
      </Paper>
    </AppShell>
  );
}
