import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '../api/client';
import type { Event, EventPage } from '../api/types';
import { useUpdates } from '../updates/UpdatesProvider';
import {
  matchesEventFilter,
  normalizePlate,
  type EventFilter,
} from './eventFilter';

interface Feed {
  /** Identifies the filter that the events were loaded for. */
  query: string;
  events: Event[];
  nextCursor: string | null;
  loaded: boolean;
}

const emptyFeed: Feed = {
  query: '',
  events: [],
  nextCursor: null,
  loaded: false,
};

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
  const query = JSON.stringify([cameraId, label, plate]);
  /** Counts first pages, to tell which list an older page belongs to. */
  const generation = useRef(0);

  useEffect(() => {
    generation.current += 1;
    let current = true;
    const arrived: Event[] = [];
    const unsubscribe = subscribeToEvents((event) => {
      if (!matchesEventFilter(event, { cameraId, label, plate })) return;
      arrived.unshift(event);
      setFeed((shown) => ({
        ...shown,
        events: [...withoutKnown([event], shown.events), ...shown.events],
      }));
    });
    api.listEvents({ camera_id: cameraId, label, plate, limit: pageSize }).then(
      (page) => {
        if (!current) return;
        // The server may have read the page before the newest of these.
        const events = [...withoutKnown(arrived, page.events), ...page.events];
        setFeed((shown) => withFirstPage(shown, query, { ...page, events }));
        setError(null);
      },
      (failure: unknown) => {
        if (current) setError(errorMessage(failure));
      },
    );
    return () => {
      current = false;
      unsubscribe();
    };
  }, [
    subscribeToEvents,
    cameraId,
    label,
    plate,
    query,
    pageSize,
    reconnects,
    reloads,
  ]);

  const { nextCursor } = feed;
  const loadMore = useCallback(async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    const startedIn = generation.current;
    try {
      const page = await api.listEvents({
        camera_id: cameraId,
        label,
        plate,
        limit: pageSize,
        cursor: nextCursor,
      });
      if (generation.current !== startedIn) return;
      setFeed((current) => {
        // The first page of a new filter may have replaced the list.
        if (current.nextCursor !== nextCursor) return current;
        const older = withoutKnown(page.events, current.events);
        return {
          ...current,
          events: [...current.events, ...older],
          nextCursor: page.next_cursor,
        };
      });
      setError(null);
    } catch (failure) {
      if (generation.current === startedIn) setError(errorMessage(failure));
    } finally {
      setLoadingMore(false);
    }
  }, [cameraId, label, plate, pageSize, nextCursor]);

  const reload = useCallback(() => {
    setReloads((count) => count + 1);
  }, []);

  // A failed load leaves the events of the previous filter; they do not match.
  const loaded = feed.loaded && !(error && feed.query !== query);
  return {
    events: feed.events,
    nextCursor,
    loaded,
    error,
    loadingMore,
    loadMore,
    reload,
  };
}

function withoutKnown(events: Event[], known: Event[]): Event[] {
  const ids = new Set(known.map((event) => event.id));
  return events.filter((event) => !ids.has(event.id));
}

/**
 * Keeps the older events that were already loaded when a refetch continues the
 * same list, so that a reconnect does not cut the page short under a reader.
 */
function withFirstPage(shown: Feed, query: string, page: EventPage): Feed {
  const refetched = new Set(page.events.map((event) => event.id));
  const oldestKept = shown.events.findLastIndex(({ id }) => refetched.has(id));
  if (shown.query === query && oldestKept >= 0) {
    return {
      ...shown,
      events: [...page.events, ...shown.events.slice(oldestKept + 1)],
    };
  }
  return {
    query,
    events: page.events,
    nextCursor: page.next_cursor,
    loaded: true,
  };
}
