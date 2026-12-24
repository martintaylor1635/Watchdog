import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';
import type { Event } from '../api/types';
import { EventPicture } from './EventPicture';
import { WhatWasSeen } from './WhatWasSeen';

interface EventRowProps {
  event: Event;
  time: string;
  /** Leave out the camera name where every event is from the same camera. */
  showCamera: boolean;
  onOpen: () => void;
}

/** An event as a list item with a thumbnail, for narrow spaces. */
export function EventRow({ event, time, showCamera, onOpen }: EventRowProps) {
  return (
    <Box
      component="li"
      sx={{ '& + &': { borderTop: 1, borderColor: 'divider' } }}
    >
      <ButtonBase
        onClick={onOpen}
        sx={{
          width: '100%',
          px: 'var(--row-inset, 12px)',
          py: 1.25,
          gap: 1.5,
          textAlign: 'left',
          '@media (hover: hover)': { '&:hover': { bgcolor: 'action.hover' } },
          '&:focus-visible': { outlineOffset: -2 },
        }}
      >
        <Box
          sx={{
            width: 'clamp(92px, 34%, 136px)',
            flexShrink: 0,
            borderRadius: '8px',
            overflow: 'hidden',
          }}
        >
          <EventPicture event={event} ratio={3 / 2} />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <WhatWasSeen detection={event.detection} />
          <Typography variant="body2" noWrap sx={{ mt: 0.5 }}>
            <time dateTime={event.occurred_at}>{time}</time>
            {showCamera && ` · ${event.camera_name}`}
          </Typography>
          <Typography variant="body2" noWrap sx={{ color: 'text.secondary' }}>
            {event.rule_name}
          </Typography>
        </Box>
      </ButtonBase>
    </Box>
  );
}
