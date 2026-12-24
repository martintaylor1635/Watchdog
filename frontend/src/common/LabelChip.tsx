import Box from '@mui/material/Box';
import Chip, { type ChipProps } from '@mui/material/Chip';
import { labelColor, labelText } from './detectionDisplay';

/** A label with the colour its boxes have in the video. */
export function LabelChip({
  label,
  ...chipProps
}: { label: string } & Omit<ChipProps, 'label' | 'icon' | 'sx'>) {
  return (
    <Chip
      size="small"
      label={
        <Box
          component="span"
          sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}
        >
          <LabelSwatch label={label} />
          {labelText(label)}
        </Box>
      }
      {...chipProps}
      sx={{ fontWeight: 500 }}
    />
  );
}

/** The colour of a label's boxes; outlined, as some are pale on white. */
export function LabelSwatch({ label }: { label: string }) {
  return (
    <Box
      component="span"
      aria-hidden
      sx={{
        width: 10,
        height: 10,
        flexShrink: 0,
        borderRadius: '3px',
        border: '1px solid rgba(23, 25, 28, 0.45)',
        bgcolor: labelColor(label),
      }}
    />
  );
}
