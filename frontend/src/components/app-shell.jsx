import { Suspense } from "react";
import NextLink from "next/link";
import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Skeleton from "@mui/material/Skeleton";
import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import HistoryIcon from "@mui/icons-material/History";
import ManageAccountsOutlinedIcon from "@mui/icons-material/ManageAccountsOutlined";
import PeopleOutlinedIcon from "@mui/icons-material/PeopleOutlined";
import VideoLibraryOutlinedIcon from "@mui/icons-material/VideoLibraryOutlined";
import { getCurrentUser } from "@/lib/auth";
import { Brand } from "./brand";
import { NavItem } from "./nav-item";
import { UserMenu } from "./user-menu";

const NAVBAR_HEIGHT = 60;

const NAV = [
  { key: "recordings", label: "Recordings", href: "/dashboard", icon: VideoLibraryOutlinedIcon },
  { key: "projects", label: "Projects", href: "/projects", icon: FolderOutlinedIcon },
  { key: "accounts", label: "Fathom accounts", href: "/accounts", icon: ManageAccountsOutlinedIcon, adminOnly: true },
  { key: "users", label: "Users", href: "/users", icon: PeopleOutlinedIcon, adminOnly: true },
  { key: "activity", label: "Activity", href: "/activity", icon: HistoryIcon, adminOnly: true },
];

// Frame shared by every logged-in page: a navigation bar across the top and
// the page below it. `active` is the key of the current section in NAV.
export function AppShell({ children, active, maxWidth = "md" }) {
  return (
    <Box sx={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <Box
        component="header"
        sx={{
          position: "sticky",
          top: 0,
          zIndex: 10,
          height: NAVBAR_HEIGHT,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          gap: { xs: 1, sm: 2 },
          px: { xs: 2, sm: 3, md: 5 },
          bgcolor: "rgba(var(--mui-palette-background-paperChannel) / 0.72)",
          backdropFilter: "blur(24px) saturate(180%)",
          WebkitBackdropFilter: "blur(24px) saturate(180%)",
          borderBottom: "1px solid rgba(var(--mui-palette-text-primaryChannel) / 0.08)",
        }}
      >
        <NextLink href="/dashboard" style={{ display: "inline-flex", textDecoration: "none" }}>
          <Brand compact />
        </NextLink>

        <Box
          component="nav"
          aria-label="Main"
          sx={{ display: "flex", alignItems: "center", gap: 0.5, ml: { xs: 0.5, sm: 3 }, minWidth: 0 }}
        >
          {/* Until the user is known, only the items everyone may use are
              shown, so admin items never flash up for other users. */}
          <Suspense fallback={<NavItems active={active} />}>
            <NavItems active={active} withAdmin />
          </Suspense>
        </Box>

        <Box sx={{ flexGrow: 1 }} />

        <Suspense fallback={<Skeleton variant="circular" width={34} height={34} />}>
          <UserBadge />
        </Suspense>
      </Box>

      <Container component="main" maxWidth={maxWidth} sx={{ py: { xs: 3, md: 4.5 }, px: { xs: 2, sm: 3, md: 5 } }}>
        {children}
      </Container>
    </Box>
  );
}

// Admin-only items are left out for everyone else (the backend refuses those
// pages to non-admins anyway; this just avoids showing dead links).
async function NavItems({ active, withAdmin }) {
  const admin = withAdmin ? (await getCurrentUser()).admin : false;
  return NAV.filter((item) => !item.adminOnly || admin).map(({ key, label, href, icon: Icon }) => (
    <NavItem key={key} href={href} label={label} icon={<Icon sx={{ fontSize: 19 }} />} selected={key === active} />
  ));
}

async function UserBadge() {
  const user = await getCurrentUser();
  return <UserMenu email={user.email} />;
}
