"use client";

import { useActionState, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import { changePassword } from "@/app/actions/auth";
import { LinkButton } from "./link-button";

const FIELDS = [
  { name: "current", label: "Current password", autoComplete: "current-password" },
  { name: "password", label: "New password", autoComplete: "new-password", helperText: "At least 8 characters.", minLength: 8 },
  { name: "confirm", label: "Confirm new password", autoComplete: "new-password", minLength: 8 },
];

export function ChangePasswordForm() {
  const [state, formAction, pending] = useActionState(changePassword, {});
  const [show, setShow] = useState(false);

  return (
    // The fields empty themselves after each attempt; passwords are never sent back.
    <Stack component="form" action={formAction} spacing={2.5}>
      {FIELDS.map(({ name, label, autoComplete, helperText, minLength }, index) => (
        <TextField
          key={name}
          name={name}
          label={label}
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          helperText={helperText}
          required
          fullWidth
          slotProps={{
            htmlInput: { minLength, maxLength: 72 },
            input:
              index === 0
                ? {
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          aria-label={show ? "Hide passwords" : "Show passwords"}
                          onClick={() => setShow((value) => !value)}
                          edge="end"
                        >
                          {show ? <VisibilityOff /> : <Visibility />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }
                : undefined,
          }}
        />
      ))}

      {state.error && <Alert severity="error">{state.error}</Alert>}
      {state.message && <Alert severity="success">{state.message}</Alert>}

      <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
        <LinkButton href="/dashboard" color="inherit" sx={{ color: "text.secondary" }}>
          {state.message ? "Back to recordings" : "Cancel"}
        </LinkButton>
        <Button type="submit" variant="contained" loading={pending}>
          Change password
        </Button>
      </Stack>
    </Stack>
  );
}
