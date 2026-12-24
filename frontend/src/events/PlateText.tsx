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
        display: 'inline-block',
        fontFamily: FONT_MONO,
        fontWeight: 650,
        fontSize: large ? '1.25rem' : '0.8125rem',
        letterSpacing: '0.05em',
        lineHeight: 1.5,
        px: large ? 1.25 : 0.75,
        whiteSpace: 'nowrap',
        border: '1px solid',
        borderRadius: large ? '6px' : '4px',
        bgcolor: PLATE_BACKGROUND,
        color: 'text.primary',
      }}
    >
      {plate}
    </Box>
  );
}
