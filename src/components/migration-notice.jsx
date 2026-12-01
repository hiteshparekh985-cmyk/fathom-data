import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";

// Shown when the backend reports that supabase/connections.sql has not been run.
export function MigrationNotice() {
  return (
    <Alert severity="warning">
      <AlertTitle>Database update needed</AlertTitle>
      Open the Supabase SQL Editor, paste the contents of <code>backend/supabase/connections.sql</code>, run it, then
      reload this page.
    </Alert>
  );
}
