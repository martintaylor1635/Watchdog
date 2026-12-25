import { createTheme } from '@mui/material/styles';

/**
 * Watchdog has a light theme only. The surfaces are neutral so that the
 * pictures, the detection colours and the state colours are the only colour on
 * the screen.
 */
export const surface = {
  page: '#f5f6f7',
  card: '#ffffff',
  /** Around a picture that does not fill its box, and while there is none. */
  picture: '#16181b',
  /** Behind white text and buttons that lie on top of a picture. */
  overPicture: 'rgba(12, 13, 15, 0.62)',
  overPictureHover: 'rgba(12, 13, 15, 0.85)',
} as const;

export const FONT_SANS = '"Geist Variable", system-ui, sans-serif';
export const FONT_MONO = '"Geist Mono Variable", ui-monospace, monospace';

/** Phones held sideways, where every pixel of height goes to the picture. */
export const LANDSCAPE_PHONE =
  '@media (orientation: landscape) and (max-height: 500px)';
/** Screens with navigation on the left instead of along the bottom. */
export const WITH_SIDE_NAV =
  '@media (min-width: 900px), (orientation: landscape) and (max-height: 500px)';

/** Smallest size of anything people press with a finger. */
export const TOUCH_TARGET = 44;

const INK = '#17191c';
const BLUE = '#2563eb';
const GREEN = '#15803d';
const DIVIDER = 'rgba(23, 25, 28, 0.1)';
const CONTROL_OUTLINE = 'rgba(23, 25, 28, 0.2)';

const focusRing = {
  outline: `2px solid ${BLUE}`,
  outlineOffset: 2,
} as const;

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: INK, dark: '#33373d', contrastText: '#ffffff' },
    success: { main: GREEN },
    warning: { main: '#b45309' },
    error: { main: '#c62828' },
    info: { main: BLUE },
    background: { default: surface.page, paper: surface.card },
    text: { primary: INK, secondary: '#5a616a' },
    divider: DIVIDER,
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: FONT_SANS,
    h1: {
      fontSize: '1.375rem',
      fontWeight: 600,
      lineHeight: 1.25,
      letterSpacing: '-0.02em',
    },
    h2: {
      fontSize: '1rem',
      fontWeight: 600,
      lineHeight: 1.4,
      letterSpacing: '-0.01em',
    },
    subtitle1: { fontSize: '0.9375rem', fontWeight: 550, lineHeight: 1.4 },
    subtitle2: { fontSize: '0.875rem', fontWeight: 550, lineHeight: 1.4 },
    body1: { fontSize: '0.9375rem', lineHeight: 1.5 },
    body2: { fontSize: '0.8125rem', lineHeight: 1.5 },
    caption: { fontSize: '0.75rem', lineHeight: 1.4 },
    button: { fontWeight: 550, textTransform: 'none', letterSpacing: 0 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: { WebkitTextSizeAdjust: '100%' },
        body: {
          fontVariantNumeric: 'tabular-nums',
          overscrollBehaviorY: 'none',
        },
        '@media (prefers-reduced-motion: reduce)': {
          '*, *::before, *::after': {
            animationDuration: '0.01ms !important',
            transitionDuration: '0.01ms !important',
          },
        },
      },
    },
    MuiButtonBase: {
      defaultProps: { disableRipple: true },
      styleOverrides: { root: { '&:focus-visible': focusRing } },
    },
    MuiLink: { styleOverrides: { root: { '&:focus-visible': focusRing } } },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { minHeight: 40, paddingInline: 16, borderRadius: 8 },
        sizeSmall: { minHeight: 32, paddingInline: 12 },
        outlined: { borderColor: CONTROL_OUTLINE },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: { width: TOUCH_TARGET, height: TOUCH_TARGET, borderRadius: 8 },
        sizeSmall: { width: 36, height: 36 },
      },
    },
    MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
    MuiDialog: {
      styleOverrides: {
        paper: { borderRadius: 14 },
        paperFullScreen: { borderRadius: 0 },
      },
    },
    MuiDialogTitle: {
      styleOverrides: { root: { fontSize: '1.0625rem', fontWeight: 600 } },
    },
    MuiMenu: {
      styleOverrides: {
        paper: { border: `1px solid ${DIVIDER}` },
      },
    },
    MuiMenuItem: {
      styleOverrides: {
        // The menu cuts off anything outside its items.
        root: { '&:focus-visible': { outlineOffset: -2 } },
      },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: { backgroundColor: INK, fontSize: '0.75rem' },
      },
    },
    MuiChip: { styleOverrides: { root: { borderRadius: 6 } } },
    MuiOutlinedInput: {
      styleOverrides: {
        // iOS zooms the page when a field with smaller text gets the focus.
        input: { '@media (pointer: coarse)': { fontSize: '1rem' } },
        notchedOutline: { borderColor: CONTROL_OUTLINE },
      },
    },
    MuiSwitch: {
      styleOverrides: {
        root: { width: 44, height: 26, padding: 0, margin: 6 },
        switchBase: {
          padding: 3,
          color: '#fff',
          '&.Mui-checked': {
            transform: 'translateX(18px)',
            color: '#fff',
            '& + .MuiSwitch-track': { backgroundColor: GREEN, opacity: 1 },
          },
          '&.Mui-focusVisible + .MuiSwitch-track': focusRing,
        },
        thumb: { width: 20, height: 20, boxShadow: 'none' },
        track: { borderRadius: 13, backgroundColor: '#a3a9b1', opacity: 1 },
      },
    },
  },
});
