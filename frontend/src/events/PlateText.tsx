import Box from '@mui/material/Box';
import { PLATE_BACKGROUND } from '../common/detectionDisplay';
import { FONT_MONO } from '../theme';

/** A number plate styled like one, so it stands out from other text. */
export function PlateText({
  plate,
  large = false,
}: {
  plate: string;
  large?: boolean;
}) {
  return (
    <Box
      component="span"
      aria-label={`Plate ${plate}`}
      sx={{
        fontFamily: FONT_MONO,
        fontWeight: 700,
        fontSize: large ? '1.375rem' : '0.875rem',
        letterSpacing: '0.04em',
        lineHeight: 1.45,
        px: 0.75,
        borderRadius: '4px',
        bgcolor: PLATE_BACKGROUND,
        color: '#000',
      }}
    >
      {plate}
    </Box>
  );
}
