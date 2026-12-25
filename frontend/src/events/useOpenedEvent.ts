import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { Event } from '../api/types';

/**
 * The event shown in the dialog. It is kept in the browser's history, so that
 * the back gesture of a phone closes the dialog instead of leaving the page.
 * The history gets only its ID, as it outlives the session.
 */
export function useOpenedEvent(events: Event[]) {
  const location = useLocation();
  const navigate = useNavigate();
  // The list may drop an old event while it is open.
  const [lastShown, setLastShown] = useState<Event>();
  const state = location.state as { openedEventId?: string } | null;
  const openedId = state?.openedEventId;
  const isOpened = (event: Event | undefined) => event?.id === openedId;
  const openedEvent = openedId
    ? (events.find(isOpened) ?? (isOpened(lastShown) ? lastShown : undefined))
    : undefined;
  return {
    openedEvent,
    show: (event: Event) => {
      setLastShown(event);
      void navigate(location, {
        state: { openedEventId: event.id },
        // One step back closes the dialog, however many events were seen.
        replace: openedId !== undefined,
      });
    },
    close: () => {
      void navigate(-1);
    },
  };
}
