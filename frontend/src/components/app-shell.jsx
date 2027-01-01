import { Suspense } from "react";
import NextLink from "next/link";
import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Skeleton from "@mui/material/Skeleton";
import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import HistoryIcon from "@mui/icons-material/History";
import LinkOffIcon from "@mui/icons-material/LinkOff";
import ManageAccountsOutlinedIcon from "@mui/icons-material/ManageAccountsOutlined";
import PeopleOutlinedIcon from "@mui/icons-material/PeopleOutlined";
import VideoLibraryOutlinedIcon from "@mui/icons-material/VideoLibraryOutlined";
import { getCurrentUser } from "@/lib/auth";
import { Brand } from "./brand";
import { GlobalSearch } from "./global-search";
import { MappedToast } from "./mapped-toast";
import { NavItem } from "./nav-item";
import { ThemeToggle } from "./theme-toggle";
import { UnmappedCount } from "./unmapped-count";
import { UnsortedBell } from "./unsorted-bell";
import { UserMenu } from "./user-menu";

// Sidebar width: icons only below md, icon + label from md up.
const SIDEBAR_WIDTH = { xs: 72, md: 240 };
const TOPBAR_HEIGHT = 64;

const NAV = [
  { key: "recordings", label: "Recordings", href: "/dashboard", icon: VideoLibraryOutlinedIcon },
  { key: "projects", label: "Client-Projects", href: "/projects", icon: FolderOutlinedIcon },
  { key: "unmapped", label: "Unmapped", href: "/unmapped", icon: LinkOffIcon, sortersOnly: true },
  { key: "accounts", label: "Fathom accounts", href: "/accounts", icon: ManageAccountsOutlinedIcon, adminOnly: true },
  { key: "users", label: "Users", href: "/users", icon: PeopleOutlinedIcon, adminOnly: true },
  { key: "activity", label: "Activity", href: "/activity", icon: HistoryIcon, adminOnly: true },
];

// Frame shared by every logged-in page: a navigation sidebar on the left and
// the page to its right. `active` is the key of the current section in NAV.
export function AppShell({ children, active, maxWidth = "md" }) {
  return (
    <Box sx={{ minHeight: "100dvh", display: "flex" }}>
      <Box
        component="aside"
        sx={{
          position: "sticky",
          top: 0,
          zIndex: 10,
          height: "100dvh",
          width: SIDEBAR_WIDTH,
          flexShrink: 0,
          display: "flex",
          flexDirection: "column",
          gap: 3,
          px: { xs: 1.5, md: 2 },
          py: 2.5,
          bgcolor: "rgba(var(--mui-palette-background-paperChannel) / 0.72)",
          backdropFilter: "blur(24px) saturate(180%)",
          WebkitBackdropFilter: "blur(24px) saturate(180%)",
          borderRight: "1px solid rgba(var(--mui-palette-text-primaryChannel) / 0.08)",
        }}
      >
        {/* A plain link: this is a server component, so NextLink cannot be
            passed to a MUI component as its `component`. */}
        <NextLink href="/dashboard" style={{ textDecoration: "none" }}>
          <Box
            sx={{
              display: "flex",
              justifyContent: { xs: "center", md: "flex-start" },
              px: { md: 1 },
              // The name shows only when the sidebar is wide.
              "& .MuiTypography-root": { display: { xs: "none", md: "block" } },
            }}
          >
            <Brand />
          </Box>
        </NextLink>

        <Box component="nav" aria-label="Main" sx={{ display: "flex", flexDirection: "column", gap: 0.5, flexGrow: 1, minHeight: 0, overflowY: "auto" }}>
          {/* Until the user is known, only the items everyone may use are
              shown, so admin items never flash up for other users. */}
          <Suspense fallback={<NavItems active={typeof active === "string" ? active : undefined} />}>
            <NavItems active={active} withAdmin />
          </Suspense>
        </Box>

      </Box>

      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        {/* Top bar: the global search on the left, the account menu on the right. */}
        <Box
          component="header"
          sx={{
            position: "sticky",
            top: 0,
            zIndex: 9,
            height: TOPBAR_HEIGHT,
            display: "flex",
            alignItems: "center",
            gap: 2,
            px: { xs: 2, sm: 3, md: 5 },
            bgcolor: "rgba(var(--mui-palette-background-paperChannel) / 0.72)",
            backdropFilter: "blur(24px) saturate(180%)",
            WebkitBackdropFilter: "blur(24px) saturate(180%)",
            borderBottom: "1px solid rgba(var(--mui-palette-text-primaryChannel) / 0.08)",
          }}
        >
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Suspense fallback={<Skeleton variant="rounded" height={40} sx={{ maxWidth: 520 }} />}>
              <GlobalSearch />
            </Suspense>
          </Box>
          <Suspense fallback={null}>
            <SortingBell />
          </Suspense>
          <ThemeToggle />
          <Suspense fallback={<Skeleton variant="circular" width={34} height={34} />}>
            <UserBadge />
          </Suspense>
        </Box>

        <Container component="main" maxWidth={maxWidth} sx={{ py: { xs: 2.5, md: 3 }, px: { xs: 2, sm: 3, md: 5 } }}>
          {children}
        </Container>
        <MappedToast />
      </Box>
    </Box>
  );
}

// Admin-only items are left out for everyone else (the backend refuses those
// pages to non-admins anyway; this just avoids showing dead links).
// `active` may be a promise, when the page reads it from its URL.
async function NavItems({ active, withAdmin }) {
  const current = await active;
  const { admin, manager } = withAdmin ? await getCurrentUser() : {};
  return NAV.filter((item) => (!item.adminOnly || admin) && (!item.sortersOnly || admin || manager)).map(({ key, label, href, icon: Icon }) => (
    <NavItem key={key} href={href} label={label} icon={<Icon sx={{ fontSize: 19 }} />} selected={key === current} extra={key === "unmapped" ? <UnmappedCount /> : null} />
  ));
}

async function SortingBell() {
  const { admin, manager } = await getCurrentUser();
  return admin || manager ? <UnsortedBell /> : null;
}

async function UserBadge() {
  const user = await getCurrentUser();
  return <UserMenu email={user.email} />;
}
