import { useLocation, useNavigate } from 'react-router';
import type { Event } from '../api/types';

/**
 * The event shown in the dialog. It is kept in the browser's history, so that
 * the back gesture of a phone closes the dialog instead of leaving the page.
 */
export function useOpenedEvent() {
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as { openedEvent?: Event } | null;
  const openedEvent = state?.openedEvent ?? null;
  return {
    openedEvent,
    show: (event: Event) => {
      void navigate(location, {
        state: { openedEvent: event },
        // One step back closes the dialog, however many events were seen.
        replace: openedEvent !== null,
      });
    },
    close: () => {
      void navigate(-1);
    },
  };
}
