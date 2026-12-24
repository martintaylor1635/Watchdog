import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { Detection } from '../api/types';
import { confidenceText } from '../common/detectionDisplay';
import { LabelChip } from '../common/LabelChip';
import { PlateText } from '../events/PlateText';

/** Everything in the latest frame, most confident first. */
export function DetectionList({
  detections,
}: {
  detections: readonly Detection[];
}) {
  if (detections.length === 0) {
    return (
      <Typography color="text.secondary" sx={{ py: 1 }}>
        Nothing detected right now.
      </Typography>
    );
  }
  const sorted = [...detections].sort((a, b) => b.confidence - a.confidence);
  return (
    <List dense disablePadding aria-label="In view now">
      {sorted.map((detection, index) => (
        <ListItem
          key={detection.track_id ?? `untracked-${index}`}
          disableGutters
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <LabelChip label={detection.label} />
            {detection.plate && <PlateText plate={detection.plate} />}
            <Typography variant="body2" color="text.secondary">
              {confidenceText(detection.confidence)}
              {detection.track_id !== null && ` · #${detection.track_id}`}
            </Typography>
          </Stack>
        </ListItem>
      ))}
    </List>
  );
}
