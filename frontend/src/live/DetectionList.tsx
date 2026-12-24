import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import type { Detection } from '../api/types';
import { confidenceText, labelText } from '../common/detectionDisplay';
import { LabelSwatch } from '../common/LabelChip';
import { PlateText } from '../events/PlateText';

const ROW_HEIGHT = 40;
/** Few enough that the space they keep does not look like a mistake. */
const MAX_KEPT_ROWS = 6;

interface DetectionListProps {
  /** Null without a live picture, when nobody knows what is in view. */
  detections: readonly Detection[] | null;
}

/** Everything in the latest frame, in an order that does not change. */
export function DetectionList({ detections }: DetectionListProps) {
  // Objects come and go all the time. Keeping the space of the most seen so
  // far stops what is below from moving with them.
  const [keptRows, setKeptRows] = useState(1);
  const count = detections?.length ?? 0;
  const rows = Math.min(count, MAX_KEPT_ROWS);
  if (rows > keptRows) setKeptRows(rows);
  return (
    <Box sx={{ mt: 0.5 }} style={{ minHeight: keptRows * ROW_HEIGHT }}>
      {detections && count > 0 ? (
        <Box
          component="ul"
          aria-label="In view now"
          sx={{ m: 0, p: 0, listStyle: 'none' }}
        >
          {inStableOrder(detections).map((detection, index) => (
            <DetectionRow
              key={detection.track_id ?? `untracked-${index}`}
              detection={detection}
            />
          ))}
        </Box>
      ) : (
        <Typography
          variant="body2"
          sx={{ color: 'text.secondary', lineHeight: `${ROW_HEIGHT}px` }}
        >
          {detections ? 'Nothing detected right now.' : 'No live picture.'}
        </Typography>
      )}
    </Box>
  );
}

/** By track number, so newcomers go last, and untracked objects after that. */
function inStableOrder(detections: readonly Detection[]): Detection[] {
  const untracked = Number.MAX_SAFE_INTEGER;
  return [...detections].sort(
    (a, b) =>
      (a.track_id ?? untracked) - (b.track_id ?? untracked) ||
      a.label.localeCompare(b.label),
  );
}

function DetectionRow({ detection }: { detection: Detection }) {
  const { label, plate, track_id: trackId, confidence } = detection;
  return (
    <Box
      component="li"
      sx={{ height: ROW_HEIGHT, display: 'flex', alignItems: 'center', gap: 1 }}
    >
      <LabelSwatch label={label} />
      <Typography component="span" variant="subtitle2" noWrap>
        {labelText(label)}
      </Typography>
      {trackId !== null && (
        <Typography
          component="span"
          variant="caption"
          sx={{ color: 'text.secondary' }}
        >
          #{trackId}
        </Typography>
      )}
      {plate && <PlateText plate={plate} />}
      <Typography
        component="span"
        variant="body2"
        sx={{ ml: 'auto', color: 'text.secondary' }}
      >
        {confidenceText(confidence)}
      </Typography>
    </Box>
  );
}
