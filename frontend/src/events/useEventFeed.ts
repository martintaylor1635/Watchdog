import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api/client';
import type { Event } from '../api/types';
import { useUpdates } from '../updates/UpdatesProvider';
import {
  matchesEventFilter,
  normalizePlate,
  type EventFilter,
} from './eventFilter';

interface Feed {
  events: Event[];
  nextCursor: string | null;
  loaded: boolean;
}

const emptyFeed: Feed = { events: [], nextCursor: null, loaded: false };

/**
 * Newest-first events matching `filter`, kept current by live events, and
 * refetched after the update socket reconnects since events may have been
 * missed meanwhile.
 */
export function useEventFeed(filter: EventFilter, pageSize: number) {
  const { subscribeToEvents, reconnects } = useUpdates();
  const [feed, setFeed] = useState<Feed>(emptyFeed);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reloads, setReloads] = useState(0);
  const { cameraId, label } = filter;
  const plate = normalizePlate(filter.plate);

  useEffect(() => {
    let current = true;
    api.listEvents({ camera_id: cameraId, label, plate, limit: pageSize }).then(
      (page) => {
        if (!current) return;
        setFeed({
          events: page.events,
          nextCursor: page.next_cursor,
          loaded: true,
        });
        setError(null);
      },
      (failure: unknown) => {
        if (current) setError(errorMessage(failure));
      },
    );
    return () => {
      current = false;
    };
  }, [cameraId, label, plate, pageSize, reconnects, reloads]);

  useEffect(
    () =>
      subscribeToEvents((event) => {
        if (!matchesEventFilter(event, { cameraId, label, plate })) return;
        setFeed((current) =>
          current.events.some((known) => known.id === event.id)
            ? current
            : { ...current, events: [event, ...current.events] },
        );
      }),
    [subscribeToEvents, cameraId, label, plate],
  );

  const { nextCursor } = feed;
  const loadMore = useCallback(async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await api.listEvents({
        camera_id: cameraId,
        label,
        plate,
        limit: pageSize,
        cursor: nextCursor,
      });
      setFeed((current) => {
        const known = new Set(current.events.map((event) => event.id));
        return {
          events: [
            ...current.events,
            ...page.events.filter((event) => !known.has(event.id)),
          ],
          nextCursor: page.next_cursor,
          loaded: true,
        };
      });
      setError(null);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoadingMore(false);
    }
  }, [cameraId, label, plate, pageSize, nextCursor]);

  const reload = useCallback(() => {
    setReloads((count) => count + 1);
  }, []);

  return { ...feed, error, loadingMore, loadMore, reload };
}
