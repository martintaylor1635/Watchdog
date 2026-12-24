import List from '@mui/material/List';
import { useState } from 'react';
import type { Event } from '../api/types';
import { EventDialog } from './EventDialog';
import { EventRow } from './EventRow';

interface EventListProps {
  events: Event[];
  showCamera: boolean;
}

/** Events newest first; one opens large when clicked. */
export function EventList({ events, showCamera }: EventListProps) {
  const [opened, setOpened] = useState<Event | null>(null);
  return (
    <>
      <List disablePadding aria-label="Events">
        {events.map((event) => (
          <EventRow
            key={event.id}
            event={event}
            showCamera={showCamera}
            onOpen={() => {
              setOpened(event);
            }}
          />
        ))}
      </List>
      {opened && (
        <EventDialog
          event={opened}
          onClose={() => {
            setOpened(null);
          }}
        />
      )}
    </>
  );
}
