import { createTheme } from '@mui/material/styles';

/**
 * The surfaces are neutral so that the pictures, the detection colours and the
 * state colours are the only colour on the screen.
 */
export const surface = {
  page: '#0c0d0f',
  card: '#15171a',
  raised: '#1d2024',
  /** Behind text and buttons that lie on top of a picture. */
  overPicture: 'rgba(12, 13, 15, 0.62)',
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

const focusRing = {
  outline: '2px solid #8ab4ff',
  outlineOffset: 2,
} as const;

export const theme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: '#f2f3f5', dark: '#d3d6da', contrastText: '#0c0d0f' },
    success: { main: '#3ecf8e' },
    warning: { main: '#f5b84b' },
    error: { main: '#ff6f6b' },
    info: { main: '#8ab4ff' },
    background: { default: surface.page, paper: surface.card },
    text: { primary: '#f2f3f5', secondary: '#a1a7af' },
    divider: 'rgba(255, 255, 255, 0.09)',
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
        outlined: { borderColor: 'rgba(255, 255, 255, 0.16)' },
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
        paper: { backgroundColor: surface.card, borderRadius: 14 },
        paperFullScreen: { borderRadius: 0 },
      },
    },
    MuiDialogTitle: {
      styleOverrides: { root: { fontSize: '1.0625rem', fontWeight: 600 } },
    },
    MuiMenu: {
      styleOverrides: {
        paper: {
          backgroundColor: surface.raised,
          border: '1px solid rgba(255, 255, 255, 0.09)',
        },
      },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: { backgroundColor: '#2a2e33', fontSize: '0.75rem' },
      },
    },
    MuiChip: { styleOverrides: { root: { borderRadius: 6 } } },
    MuiOutlinedInput: {
      styleOverrides: {
        // iOS zooms the page when a field with smaller text gets the focus.
        input: { '@media (pointer: coarse)': { fontSize: '1rem' } },
        notchedOutline: { borderColor: 'rgba(255, 255, 255, 0.16)' },
      },
    },
    MuiSwitch: {
      styleOverrides: {
        root: { width: 44, height: 26, padding: 0, margin: 6 },
        switchBase: {
          padding: 3,
          color: '#c4c8ce',
          '&.Mui-checked': {
            transform: 'translateX(18px)',
            color: '#fff',
            '& + .MuiSwitch-track': { backgroundColor: '#25885c', opacity: 1 },
          },
          '&.Mui-focusVisible + .MuiSwitch-track': focusRing,
        },
        thumb: { width: 20, height: 20, boxShadow: 'none' },
        track: { borderRadius: 13, backgroundColor: '#3a3f46', opacity: 1 },
      },
    },
  },
});
