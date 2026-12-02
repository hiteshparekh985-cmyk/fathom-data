"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import NextLink from "next/link";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import ListItemIcon from "@mui/material/ListItemIcon";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Typography from "@mui/material/Typography";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import LogoutIcon from "@mui/icons-material/Logout";
import { logout } from "@/app/actions/auth";

// The avatar in the navigation bar. Clicking it opens a small menu with the
// logged-in email and the log out button.
export function UserMenu({ email }) {
  const [anchor, setAnchor] = useState(null);
  const open = Boolean(anchor);
  const initial = email.charAt(0).toUpperCase();

  return (
    <>
      <ButtonBase
        onClick={(event) => setAnchor(event.currentTarget)}
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open ? "true" : undefined}
        sx={{
          borderRadius: "50%",
          p: 0.375,
          transition: "box-shadow 120ms",
          boxShadow: (theme) => (open ? `0 0 0 2px ${theme.palette.primary.main}` : "none"),
          "&:hover": { boxShadow: (theme) => `0 0 0 2px ${theme.palette.divider}` },
          "&.Mui-focusVisible": { boxShadow: (theme) => `0 0 0 2px ${theme.palette.primary.main}` },
        }}
      >
        <Avatar sx={{ width: 34, height: 34, fontSize: 14, fontWeight: 700, bgcolor: "primary.main", color: "primary.contrastText" }}>
          {initial}
        </Avatar>
      </ButtonBase>

      <Menu
        anchorEl={anchor}
        open={open}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{
          paper: {
            variant: "outlined",
            elevation: 0,
            sx: { mt: 1, minWidth: 240, maxWidth: 320, borderRadius: 1.5, boxShadow: "0 12px 32px rgba(15, 23, 42, 0.14)" },
          },
          list: { sx: { p: 0.75 } },
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, px: 1.25, py: 1 }}>
          <Avatar sx={{ width: 38, height: 38, fontSize: 15, fontWeight: 700, bgcolor: "primary.main", color: "primary.contrastText" }}>
            {initial}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography noWrap sx={{ fontSize: 14, fontWeight: 600, lineHeight: 1.3 }}>
              {email.split("@")[0]}
            </Typography>
            <Typography noWrap color="textSecondary" title={email} sx={{ fontSize: 13, lineHeight: 1.3 }}>
              {email}
            </Typography>
          </Box>
        </Box>
        <Divider sx={{ my: 0.75 }} />
        <MenuItem component={NextLink} href="/settings/password" onClick={() => setAnchor(null)} sx={{ fontSize: 14, borderRadius: 1, minHeight: 38 }}>
          <ListItemIcon sx={{ minWidth: 32 }}>
            <LockOutlinedIcon sx={{ fontSize: 18 }} />
          </ListItemIcon>
          Change password
        </MenuItem>
        <form action={logout}>
          <LogoutItem />
        </form>
      </Menu>
    </>
  );
}

// The log out button. Logging out takes a moment (the server ends the session,
// then the login page loads), so while it runs the button shows a spinner and
// "Logging out..." and can not be clicked twice. Must sit inside the form.
function LogoutItem() {
  const { pending } = useFormStatus();
  return (
    <MenuItem component="button" type="submit" disabled={pending} sx={{ width: "100%", fontSize: 14, borderRadius: 1, minHeight: 38 }}>
      <ListItemIcon sx={{ minWidth: 32 }}>
        {pending ? <CircularProgress size={16} thickness={5} /> : <LogoutIcon sx={{ fontSize: 18 }} />}
      </ListItemIcon>
      {pending ? "Logging out..." : "Log out"}
    </MenuItem>
  );
}
