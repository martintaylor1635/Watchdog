import ImageNotSupportedOutlinedIcon from '@mui/icons-material/ImageNotSupportedOutlined';
import Box from '@mui/material/Box';
import ListItemButton from '@mui/material/ListItemButton';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { snapshotUrl } from '../api/client';
import type { Event } from '../api/types';
import { confidenceText } from '../common/detectionDisplay';
import { exactTime, shortTime } from '../common/formatTime';
import { LabelChip } from '../common/LabelChip';
import { PlateText } from './PlateText';

interface EventRowProps {
  event: Event;
  /** Leave out the camera name where every event is from the same camera. */
  showCamera: boolean;
  onOpen: () => void;
}

export function EventRow({ event, showCamera, onOpen }: EventRowProps) {
  const { detection } = event;
  return (
    <ListItemButton divider onClick={onOpen} sx={{ gap: 1.5, py: 1 }}>
      <Thumbnail eventId={event.id} />
      <Stack spacing={0.5} sx={{ minWidth: 0, flex: 1 }}>
        <Stack
          direction="row"
          spacing={1}
          sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}
        >
          <LabelChip label={detection.label} />
          {detection.plate && <PlateText plate={detection.plate} />}
        </Stack>
        <Typography variant="body2" color="text.secondary">
          {[
            confidenceText(detection.confidence),
            showCamera ? event.camera_name : null,
            event.rule_name,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Typography>
      </Stack>
      <Tooltip title={exactTime(event.occurred_at)}>
        <Typography
          component="time"
          dateTime={event.occurred_at}
          variant="body2"
          sx={{ whiteSpace: 'nowrap', alignSelf: 'flex-start' }}
        >
          {shortTime(event.occurred_at)}
        </Typography>
      </Tooltip>
    </ListItemButton>
  );
}

function Thumbnail({ eventId }: { eventId: string }) {
  const [missing, setMissing] = useState(false);
  const frame = {
    width: { xs: 88, sm: 128 },
    aspectRatio: '16 / 9',
    flexShrink: 0,
    borderRadius: 1,
    bgcolor: 'action.hover',
  };
  if (missing) {
    return (
      <Box sx={{ ...frame, display: 'grid', placeItems: 'center' }}>
        <ImageNotSupportedOutlinedIcon
          titleAccess="No snapshot"
          color="disabled"
        />
      </Box>
    );
  }
  return (
    <Box
      component="img"
      src={snapshotUrl(eventId)}
      alt=""
      loading="lazy"
      onError={() => {
        setMissing(true);
      }}
      sx={{ ...frame, objectFit: 'cover' }}
    />
  );
}
