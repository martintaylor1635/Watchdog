import Box from '@mui/material/Box';
import Chip, { type ChipProps } from '@mui/material/Chip';
import { labelColor } from './detectionDisplay';

/** A label with the colour its boxes have in the video. */
export function LabelChip({
  label,
  ...chipProps
}: { label: string } & Omit<ChipProps, 'label' | 'icon'>) {
  return (
    <Chip
      size="small"
      variant="outlined"
      label={label}
      icon={
        <Box
          component="span"
          aria-hidden
          sx={{
            width: 10,
            height: 10,
            borderRadius: '2px',
            bgcolor: labelColor(label),
          }}
        />
      }
      {...chipProps}
    />
  );
}
