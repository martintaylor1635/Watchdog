import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { Event } from '../api/types';

/**
 * Kept beside the history, as the list may drop the event while it is open or
 * not have it any more when someone comes back.
 */
let lastShown: Event | undefined;

/**
 * The event shown in the dialog. It is kept in the browser's history, so that
 * the back gesture of a phone closes the dialog instead of leaving the page.
 * The history gets only its ID, as it outlives the session.
 */
export function useOpenedEvent(events: Event[]) {
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as { openedEventId?: string } | null;
  const openedId = state?.openedEventId;
  const isOpened = (event: Event | undefined) => event?.id === openedId;
  const openedEvent = openedId
    ? (events.find(isOpened) ?? (isOpened(lastShown) ? lastShown : undefined))
    : undefined;

  useEffect(() => {
    if (openedEvent) {
      lastShown = openedEvent;
    } else if (openedId) {
      // After a reload; otherwise it would open once the list gets it.
      void navigate(location, { replace: true, state: null });
    }
  }, [openedEvent, openedId, navigate, location]);

  return {
    openedEvent,
    show: (event: Event) => {
      lastShown = event;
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
