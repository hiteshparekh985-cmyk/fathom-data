"use client";

import { useActionState, useState } from "react";
import NextLink from "next/link";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutlined";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import { Brand } from "./brand";

const FEATURES = [
  "Recordings from every connected account",
  "Summaries, action items and full transcripts",
  "Filter by account, date and status",
];

const COPY = {
  login: {
    title: "Welcome back",
    subtitle: "Log in to your account to continue.",
    submit: "Log in",
    switchText: "No account yet?",
    switchLink: "Sign up",
    switchHref: "/signup",
  },
  signup: {
    title: "Create your account",
    subtitle: "Enter your email and choose a password.",
    submit: "Sign up",
    switchText: "Already have an account?",
    switchLink: "Log in",
    switchHref: "/login",
  },
};

export function AuthForm({ mode, action }) {
  const [state, formAction, pending] = useActionState(action, {});
  const [showPassword, setShowPassword] = useState(false);
  const copy = COPY[mode];
  const isLogin = mode === "login";

  return (
    <Box sx={{ minHeight: "100dvh", display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" } }}>
      {/* Brand side: always dark, hidden on phones */}
      <Box
        sx={{
          display: { xs: "none", md: "flex" },
          flexDirection: "column",
          justifyContent: "space-between",
          p: 6,
          color: "#fff",
          background:
            "radial-gradient(120% 80% at 0% 0%, rgba(45,212,191,0.22), transparent 60%), linear-gradient(165deg, #0b3b3a 0%, #071a2b 55%, #050b16 100%)",
        }}
      >
        <Brand onDark />
        <Box sx={{ maxWidth: 420 }}>
          <Typography variant="h3" component="p" sx={{ fontWeight: 700, letterSpacing: "-0.02em", mb: 1.5 }}>
            Your meetings, organised
          </Typography>
          <Typography sx={{ color: "rgba(255,255,255,0.72)", fontSize: 17, mb: 4 }}>
            Every meeting from all your Fathom accounts, in one searchable place.
          </Typography>
          <Stack spacing={1.75}>
            {FEATURES.map((feature) => (
              <Box key={feature} sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                <CheckCircleOutlineIcon sx={{ fontSize: 20, color: "#5eead4" }} />
                <Typography sx={{ color: "rgba(255,255,255,0.88)", fontSize: 15 }}>{feature}</Typography>
              </Box>
            ))}
          </Stack>
        </Box>
        <Typography sx={{ color: "rgba(255,255,255,0.45)", fontSize: 13 }}>
          Access is limited to approved team members.
        </Typography>
      </Box>

      {/* Form side */}
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", px: 3, py: 6 }}>
        <Box sx={{ width: "100%", maxWidth: 400 }}>
          <Box sx={{ display: { xs: "block", md: "none" }, mb: 5 }}>
            <Brand />
          </Box>

          <Typography variant="h4" component="h1" sx={{ mb: 1 }}>
            {copy.title}
          </Typography>
          <Typography color="textSecondary" sx={{ mb: 4 }}>
            {copy.subtitle}
          </Typography>

          <Stack component="form" action={formAction} spacing={2.5}>
            <TextField
              name="email"
              label="Email"
              type="email"
              autoComplete="email"
              defaultValue={state.email ?? ""}
              required
              fullWidth
            />
            <TextField
              name="password"
              label="Password"
              type={showPassword ? "text" : "password"}
              autoComplete={isLogin ? "current-password" : "new-password"}
              helperText={isLogin ? undefined : "At least 8 characters."}
              required
              fullWidth
              slotProps={{
                htmlInput: { minLength: isLogin ? undefined : 8, maxLength: 72 },
                input: {
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        onClick={() => setShowPassword((show) => !show)}
                        edge="end"
                      >
                        {showPassword ? <VisibilityOff /> : <Visibility />}
                      </IconButton>
                    </InputAdornment>
                  ),
                },
              }}
            />

            {state.error && <Alert severity="error">{state.error}</Alert>}
            {state.message && <Alert severity="success">{state.message}</Alert>}

            <Button type="submit" variant="contained" size="large" loading={pending} fullWidth>
              {copy.submit}
            </Button>
          </Stack>

          <Typography color="textSecondary" sx={{ mt: 4, fontSize: 14 }}>
            {copy.switchText}{" "}
            <Link component={NextLink} href={copy.switchHref} underline="hover" sx={{ fontWeight: 600 }}>
              {copy.switchLink}
            </Link>
          </Typography>
        </Box>
      </Box>
    </Box>
  );
}
