/**
 * Puts the label of a text field above its box, where it stays readable
 * however long the label or the value is.
 */
export const labelAboveField = {
  '& .MuiInputLabel-root': {
    position: 'static',
    transform: 'none',
    maxWidth: 'none',
    whiteSpace: 'normal',
    mb: 0.75,
    typography: 'subtitle2',
    color: 'text.primary',
    '&.Mui-focused': { color: 'text.primary' },
    '&.Mui-error': { color: 'error.main' },
  },
  // Without a label on the border there is no gap to leave for it.
  '& .MuiOutlinedInput-notchedOutline': {
    top: 0,
    '& legend': { display: 'none' },
  },
  '& .MuiInputBase-input::placeholder': { color: 'text.secondary', opacity: 1 },
  '& .MuiFormHelperText-root': { mx: 0, typography: 'body2' },
  // The server words errors to follow a field name: "must not be empty".
  '& .Mui-error::first-letter': { textTransform: 'uppercase' },
} as const;
