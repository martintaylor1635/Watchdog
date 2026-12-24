import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';
import type { Event } from '../api/types';
import { clockTime } from '../common/formatTime';
import { EventPicture } from './EventPicture';
import { WhatWasSeen } from './WhatWasSeen';

interface EventCardProps {
  event: Event;
  onOpen: () => void;
}

/** An event led by its picture, for screens with room for a grid. */
export function EventCard({ event, onOpen }: EventCardProps) {
  return (
    <Box component="li" sx={{ display: 'grid', minWidth: 0 }}>
      <ButtonBase
        onClick={onOpen}
        sx={{
          flexDirection: 'column',
          alignItems: 'stretch',
          justifyContent: 'flex-start',
          textAlign: 'left',
          bgcolor: 'background.paper',
          border: 1,
          borderColor: 'divider',
          borderRadius: 1,
          overflow: 'hidden',
          '&:hover': { borderColor: 'text.secondary' },
        }}
      >
        <EventPicture event={event} ratio={16 / 9} />
        <Box sx={{ px: 1.5, pt: 1.25, pb: 1.5 }}>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
            }}
          >
            <WhatWasSeen detection={event.detection} />
            <Typography
              component="time"
              dateTime={event.occurred_at}
              variant="body2"
              noWrap
              sx={{ flexShrink: 0 }}
            >
              {clockTime(event.occurred_at)}
            </Typography>
          </Box>
          <Typography
            variant="body2"
            noWrap
            sx={{ mt: 0.25, color: 'text.secondary' }}
          >
            {event.camera_name} · {event.rule_name}
          </Typography>
        </Box>
      </ButtonBase>
    </Box>
  );
}
