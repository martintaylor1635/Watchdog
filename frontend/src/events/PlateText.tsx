import Box from '@mui/material/Box';
import { PLATE_BACKGROUND } from '../common/detectionDisplay';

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
        fontFamily: '"Roboto Mono", monospace',
        fontWeight: 700,
        fontSize: large ? '1.5rem' : '1rem',
        letterSpacing: '0.08em',
        lineHeight: 1.3,
        px: 0.75,
        borderRadius: 0.5,
        bgcolor: PLATE_BACKGROUND,
        color: '#000',
      }}
    >
      {plate}
    </Box>
  );
}
