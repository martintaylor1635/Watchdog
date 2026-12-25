import Box from '@mui/material/Box';
import type { Event } from '../api/types';
import { shortTime } from '../common/formatTime';
import { EventDialog } from './EventDialog';
import { EventRow } from './EventRow';
import { useOpenedEvent } from './useOpenedEvent';

interface EventListProps {
  events: Event[];
  showCamera: boolean;
}

/** Events newest first in a compact list; one opens large when clicked. */
export function EventList({ events, showCamera }: EventListProps) {
  const { openedEvent, show, close } = useOpenedEvent(events);
  return (
    <>
      <Box
        component="ul"
        aria-label="Events"
        sx={{ m: 0, p: 0, listStyle: 'none' }}
      >
        {events.map((event) => (
          <EventRow
            key={event.id}
            event={event}
            time={shortTime(event.occurred_at)}
            showCamera={showCamera}
            onOpen={() => {
              show(event);
            }}
          />
        ))}
      </Box>
      {openedEvent && (
        <EventDialog
          event={openedEvent}
          events={events}
          onShow={show}
          onClose={close}
        />
      )}
    </>
  );
}
