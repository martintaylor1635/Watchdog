import { useEffect, useState } from 'react';
import type { Event } from '../api/types';

/**
 * Holds back events that arrive while the page is scrolled down, since adding
 * them at the top would move everything under someone's thumb. They show once
 * the page is back at the top.
 */
export function useHeldBackEvents(events: Event[]) {
  /** Null at the top of the page, where new events show at once. */
  const [newestShownId, setNewestShownId] = useState<string | null>(null);

  useEffect(() => {
    const onScroll = () => {
      if (window.scrollY <= 0) {
        setNewestShownId(null);
        return;
      }
      setNewestShownId((current) =>
        // Another filter may have replaced the event with a different list.
        events.some((event) => event.id === current)
          ? current
          : (events[0]?.id ?? null),
      );
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, [events]);

  const heldBack = Math.max(
    0,
    events.findIndex((event) => event.id === newestShownId),
  );
  return { shown: events.slice(heldBack), heldBack };
}
