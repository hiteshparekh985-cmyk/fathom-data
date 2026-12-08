"use client";

import { createTheme } from "@mui/material/styles";

// One theme for the whole app. Light/dark follows the system until the user picks one.
//
// The look follows Apple's iOS conventions: the grey "grouped" page background
// with white cards on it, cards separated by a soft shadow instead of an
// outline, large rounded corners, pill-shaped buttons, and controls that give
// a little when pressed. The brand's teal stays as the accent colour.
const CARD_SHADOW = "0 1px 2px rgba(0, 0, 0, 0.04), 0 6px 20px rgba(0, 0, 0, 0.05)";
const POPUP_SHADOW = "0 2px 6px rgba(0, 0, 0, 0.06), 0 18px 48px rgba(0, 0, 0, 0.16)";
// iOS's translucent grey used behind fields and segmented controls.
const FILL = "rgba(118, 118, 128, 0.12)";
const SPRING = "cubic-bezier(0.2, 0.8, 0.2, 1)";

const glass = (theme) => ({
  backgroundColor: `rgba(${theme.vars.palette.background.paperChannel} / 0.82)`,
  backdropFilter: "blur(28px) saturate(180%)",
  WebkitBackdropFilter: "blur(28px) saturate(180%)",
});

export const theme = createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: "#0f766e", dark: "#0b5d57", light: "#14958b", contrastText: "#ffffff" },
        success: { main: "#1f8a3b" },
        warning: { main: "#b45309" },
        error: { main: "#d70015" },
        text: { primary: "#1c1c1e", secondary: "#6c6c70" },
        divider: "#e5e5ea",
        background: { default: "#f2f2f7", paper: "#ffffff" },
      },
    },
    dark: {
      palette: {
        primary: { main: "#2dd4bf", dark: "#14b8a6", light: "#5eead4", contrastText: "#04201d" },
        error: { main: "#ff6961" },
        text: { primary: "#f2f2f7", secondary: "#a1a1a8" },
        divider: "#2c2c2e",
        background: { default: "#000000", paper: "#1c1c1e" },
      },
    },
  },
  shape: { borderRadius: 12 },
  typography: {
    // Apple's own typeface on Apple devices; the bundled one everywhere else.
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", var(--font-geist-sans), system-ui, sans-serif',
    fontSize: 14,
    h3: { fontWeight: 700, letterSpacing: "-0.025em" },
    h4: { fontSize: "1.75rem", fontWeight: 700, letterSpacing: "-0.022em", lineHeight: 1.2 },
    h5: { fontSize: "1.25rem", fontWeight: 700, letterSpacing: "-0.015em" },
    h6: { fontSize: "1.0625rem", fontWeight: 600, letterSpacing: "-0.01em" },
    body1: { fontSize: "0.9375rem", lineHeight: 1.6 },
    body2: { fontSize: "0.8125rem", lineHeight: 1.55 },
    button: { textTransform: "none", fontWeight: 600 },
    overline: { fontSize: "0.6875rem", fontWeight: 600, letterSpacing: "0.06em" },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { WebkitFontSmoothing: "antialiased", MozOsxFontSmoothing: "grayscale" },
        // Page background: soft patches of colour that drift slowly behind
        // everything. Drawn once, larger than the screen, and only moved, so it
        // costs next to nothing; it stands still for people who ask for less motion.
        "body::before": {
          content: '""',
          position: "fixed",
          zIndex: -1,
          inset: "-25vmax",
          pointerEvents: "none",
          backgroundImage: [
            "radial-gradient(34vmax 34vmax at 16% 22%, rgba(20, 184, 166, 0.50), transparent 70%)",
            "radial-gradient(36vmax 36vmax at 84% 18%, rgba(59, 130, 246, 0.45), transparent 70%)",
            "radial-gradient(34vmax 34vmax at 74% 80%, rgba(168, 85, 247, 0.42), transparent 70%)",
            "radial-gradient(30vmax 30vmax at 20% 84%, rgba(236, 72, 153, 0.36), transparent 70%)",
            "radial-gradient(26vmax 26vmax at 50% 52%, rgba(251, 191, 36, 0.31), transparent 70%)",
            "radial-gradient(28vmax 28vmax at 48% 6%, rgba(6, 182, 212, 0.36), transparent 70%)",
            "radial-gradient(26vmax 26vmax at 94% 52%, rgba(249, 115, 22, 0.31), transparent 70%)",
            "radial-gradient(26vmax 26vmax at 4% 52%, rgba(132, 204, 22, 0.28), transparent 70%)",
            "radial-gradient(28vmax 28vmax at 46% 96%, rgba(99, 102, 241, 0.36), transparent 70%)",
            "radial-gradient(22vmax 22vmax at 66% 36%, rgba(244, 63, 94, 0.25), transparent 70%)",
          ].join(", "),
          // Two things happen by themselves: the patches drift, and their colours
          // turn slowly through the whole colour wheel (teal to blue to violet to
          // pink to amber to green and round again).
          animation: "page-gradient-drift 40s ease-in-out infinite alternate, page-gradient-colours 16s linear infinite",
          // Less motion asked for: nothing moves, the colours still change.
          "@media (prefers-reduced-motion: reduce)": { animation: "page-gradient-colours 16s linear infinite" },
        },
        "@keyframes page-gradient-drift": {
          "0%": { transform: "translate3d(-6vmax, -4vmax, 0) rotate(0deg) scale(1)" },
          "50%": { transform: "translate3d(5vmax, 3vmax, 0) rotate(8deg) scale(1.08)" },
          "100%": { transform: "translate3d(-3vmax, 6vmax, 0) rotate(-6deg) scale(1.04)" },
        },
        "@keyframes page-gradient-colours": {
          from: { filter: "hue-rotate(0deg)" },
          to: { filter: "hue-rotate(360deg)" },
        },
      },
    },
    MuiButtonBase: {
      // No grey ripple: controls answer a press by dimming or shrinking instead.
      defaultProps: { disableRipple: true },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: 999,
          paddingInline: 16,
          transition: `transform 160ms ${SPRING}, background-color 160ms, opacity 160ms`,
          "&:active": { transform: "scale(0.96)" },
          "@media (prefers-reduced-motion: reduce)": { transition: "none", "&:active": { transform: "none" } },
        },
        sizeSmall: { paddingInline: 12 },
        sizeLarge: { paddingBlock: 11, fontSize: "1rem" },
        outlined: ({ theme }) => ({
          borderColor: "transparent",
          backgroundColor: FILL,
          "&:hover": { borderColor: "transparent", backgroundColor: "rgba(118, 118, 128, 0.2)" },
          "&.Mui-disabled": { borderColor: "transparent" },
          "&.MuiButton-colorError": {
            backgroundColor: `rgba(${theme.vars.palette.error.mainChannel} / 0.1)`,
            "&:hover": { backgroundColor: `rgba(${theme.vars.palette.error.mainChannel} / 0.18)` },
          },
        }),
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          transition: `transform 160ms ${SPRING}, background-color 160ms`,
          "&:active": { transform: "scale(0.92)" },
          "@media (prefers-reduced-motion: reduce)": { transition: "none", "&:active": { transform: "none" } },
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        // Cards: no outline, a soft shadow lifts them off the grey page.
        outlined: ({ theme }) => ({
          borderColor: "transparent",
          boxShadow: CARD_SHADOW,
          ...theme.applyStyles("dark", { borderColor: theme.vars.palette.divider, boxShadow: "none" }),
        }),
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: ({ theme }) => ({
          borderRadius: 12,
          backgroundColor: theme.vars.palette.background.paper,
          "& .MuiOutlinedInput-notchedOutline": { borderColor: theme.vars.palette.divider },
          // Chrome autofill: keep our own colours instead of its blue box.
          "& input:-webkit-autofill": {
            WebkitBoxShadow: `0 0 0 100px ${theme.vars.palette.background.paper} inset`,
            WebkitTextFillColor: theme.vars.palette.text.primary,
            caretColor: theme.vars.palette.text.primary,
            borderRadius: "inherit",
          },
        }),
      },
    },
    // Chrome can fill saved logins before the page has finished loading, when
    // MUI can't see it yet. Move the label out of the way with CSS alone.
    MuiTextField: {
      styleOverrides: {
        root: {
          "&:has(input:-webkit-autofill)": {
            "& .MuiInputLabel-outlined": { transform: "translate(14px, -9px) scale(0.75)", maxWidth: "calc(133% - 32px)" },
            "& .MuiOutlinedInput-notchedOutline legend": { maxWidth: "100%" },
          },
        },
      },
    },
    // Date fields (@mui/x-date-pickers) use their own input; keep it the same as the rest.
    MuiPickersOutlinedInput: {
      styleOverrides: {
        root: ({ theme }) => ({
          borderRadius: 12,
          backgroundColor: theme.vars.palette.background.paper,
          "& .MuiPickersOutlinedInput-notchedOutline": { borderColor: theme.vars.palette.divider },
        }),
      },
    },
    // Menus, dropdown lists and the calendar: frosted glass with big corners.
    MuiMenu: {
      styleOverrides: {
        paper: ({ theme }) => ({ ...glass(theme), borderRadius: 14, boxShadow: POPUP_SHADOW, backgroundImage: "none" }),
        list: { padding: 6 },
      },
    },
    MuiPopover: {
      styleOverrides: {
        paper: ({ theme }) => ({ ...glass(theme), borderRadius: 14, boxShadow: POPUP_SHADOW, backgroundImage: "none" }),
      },
    },
    MuiMenuItem: {
      styleOverrides: {
        root: ({ theme }) => ({
          borderRadius: 8,
          minHeight: 38,
          "&.Mui-selected": { backgroundColor: `rgba(${theme.vars.palette.primary.mainChannel} / 0.12)` },
          "&.Mui-selected:hover": { backgroundColor: `rgba(${theme.vars.palette.primary.mainChannel} / 0.18)` },
        }),
      },
    },
    // The green-when-on switch of iOS, in the brand's colour.
    MuiSwitch: {
      styleOverrides: {
        root: { width: 42, height: 26, padding: 0, margin: 8 },
        sizeSmall: {
          width: 36,
          height: 22,
          margin: 6,
          "& .MuiSwitch-switchBase": { padding: 0, margin: 2 },
          "& .MuiSwitch-switchBase.Mui-checked": { transform: "translateX(14px)" },
          "& .MuiSwitch-thumb": { width: 18, height: 18 },
        },
        switchBase: ({ theme }) => ({
          padding: 0,
          margin: 2,
          transitionDuration: "220ms",
          "&:hover": { backgroundColor: "transparent" },
          "&.Mui-checked": {
            transform: "translateX(16px)",
            color: "#fff",
            "&:hover": { backgroundColor: "transparent" },
            "& + .MuiSwitch-track": { backgroundColor: theme.vars.palette.primary.main, opacity: 1 },
          },
          "&.Mui-focusVisible .MuiSwitch-thumb": { outline: `2px solid ${theme.vars.palette.primary.main}`, outlineOffset: 2 },
        }),
        thumb: { width: 22, height: 22, boxShadow: "0 2px 4px rgba(0, 0, 0, 0.2)", backgroundColor: "#fff" },
        track: { borderRadius: 13, backgroundColor: "rgba(120, 120, 128, 0.32)", opacity: 1 },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: { fontWeight: 500, borderRadius: 999 },
        sizeSmall: { height: 22, fontSize: "0.75rem" },
      },
    },
    MuiAlert: {
      styleOverrides: { root: { borderRadius: 14, alignItems: "center" } },
    },
    MuiDialog: {
      styleOverrides: { paper: { borderRadius: 22, boxShadow: POPUP_SHADOW, backgroundImage: "none" } },
    },
    MuiBackdrop: {
      styleOverrides: {
        // Plain dim layer, no backdrop-filter: a full-window blur behind a
        // dialog made Chrome drop the dialog from Windows screen captures
        // (Win+Shift+S). Darker than before to keep the dialog standing out.
        root: { "&:not(.MuiBackdrop-invisible)": { backgroundColor: "rgba(0, 0, 0, 0.4)" } },
      },
    },
    MuiLinearProgress: {
      styleOverrides: { root: { borderRadius: 999, backgroundColor: FILL }, bar: { borderRadius: 999 } },
    },
    MuiTooltip: {
      styleOverrides: { tooltip: { fontSize: "0.75rem", borderRadius: 8 } },
    },
  },
});
