import Box from '@mui/material/Box';
import type { CameraState } from '../api/types';

const appearance = {
  online: { text: 'Online', color: 'success.main' },
  connecting: { text: 'Connecting', color: 'warning.main' },
  error: { text: 'Error', color: 'error.main' },
  disabled: { text: 'Disabled', color: 'text.disabled' },
} as const;

/** A dot in the colour of the state, and its name. */
export function CameraStateChip({ state }: { state: CameraState }) {
  const { text, color } = appearance[state];
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.75,
        flexShrink: 0,
        typography: 'caption',
        fontWeight: 500,
        color: 'text.secondary',
        '&::before': {
          content: '""',
          width: 8,
          height: 8,
          borderRadius: '50%',
          bgcolor: color,
        },
      }}
    >
      {text}
    </Box>
  );
}
