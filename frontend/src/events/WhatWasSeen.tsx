import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { Detection } from '../api/types';
import { labelText } from '../common/detectionDisplay';
import { LabelSwatch } from '../common/LabelChip';
import { PlateText } from './PlateText';

/** The headline of an event: the detected object and its number plate. */
export function WhatWasSeen({ detection }: { detection: Detection }) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
      <LabelSwatch label={detection.label} />
      <Typography component="span" variant="subtitle1" noWrap>
        {labelText(detection.label)}
      </Typography>
      {detection.plate && <PlateText plate={detection.plate} />}
    </Stack>
  );
}
