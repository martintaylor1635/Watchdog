import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '../api/client';
import type { Event, EventPage, EventQuery } from '../api/types';
import { useUpdates } from '../updates/UpdatesProvider';
import {
  matchesEventFilter,
  normalizePlate,
  type EventFilter,
} from './eventFilter';

/**
 * How many events the list keeps when live ones arrive. A page left open would
 * otherwise grow until the browser cannot show it.
 */
const MAX_KEPT_EVENTS = 500;

/** How many more it keeps while someone reads further down. */
const EXTRA_WHILE_READING = 2000;

/** Where the events after the last one in the list begin. */
type OlderEvents = Pick<EventQuery, 'cursor'> | Pick<EventQuery, 'until'>;

interface Feed {
  /** Identifies the filter that the events were loaded for. */
  query: string;
  events: Event[];
  /** Null when the list holds the oldest event there is. */
  older: OlderEvents | null;
  /** Live events push out the oldest ones beyond this number. */
  maxEvents: number;
  loaded: boolean;
}

const emptyFeed: Feed = {
  query: '',
  events: [],
  older: null,
  maxEvents: MAX_KEPT_EVENTS,
  loaded: false,
};

/**
 * Newest-first events matching `filter`, kept current by live events, and
 * refetched whenever the update socket opens since events may have been missed
 * before.
 */
export function useEventFeed(filter: EventFilter, pageSize: number) {
  const { subscribeToEvents, openings } = useUpdates();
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
    let arrived: Event[] = [];
    let loading = true;
    const unsubscribe = subscribeToEvents((event) => {
      if (!matchesEventFilter(event, { cameraId, label, plate })) return;
      if (loading) arrived = [event, ...arrived].slice(0, MAX_KEPT_EVENTS);
      const extra = isReadingBelow() ? EXTRA_WHILE_READING : 0;
      setFeed((shown) =>
        withinLimit({ ...shown, events: withLive(event, shown.events) }, extra),
      );
    });
    api.listEvents({ camera_id: cameraId, label, plate, limit: pageSize }).then(
      (page) => {
        loading = false;
        if (!current) return;
        // The server may have read the page before the newest of these.
        const missed = arrived;
        setFeed((shown) => {
          const refetched = withFirstPage(shown, query, page);
          const events = missed.reduceRight(
            (known, event) => withLive(event, known),
            refetched.events,
          );
          return { ...refetched, events };
        });
        setError(null);
      },
      (failure: unknown) => {
        loading = false;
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
    openings,
    reloads,
  ]);

  useEffect(() => {
    const onScroll = () => {
      if (!isReadingBelow()) setFeed((shown) => withinLimit(shown));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  const { older } = feed;
  const loadMore = useCallback(async () => {
    if (!older) return;
    setLoadingMore(true);
    // The answer continues the list only if its end stays where it is.
    setFeed((current) => ({ ...current, maxEvents: Infinity }));
    const startedIn = generation.current;
    try {
      const page = await api.listEvents({
        camera_id: cameraId,
        label,
        plate,
        limit: pageSize,
        ...older,
      });
      if (generation.current !== startedIn) return;
      setFeed((current) => {
        // The first page of a new filter may have replaced the list.
        if (current.older !== older) return current;
        return {
          ...current,
          events: [
            ...current.events,
            ...withoutKnown(page.events, current.events),
          ],
          older: olderThan(page),
        };
      });
      setError(null);
    } catch (failure) {
      if (generation.current === startedIn) setError(errorMessage(failure));
    } finally {
      setLoadingMore(false);
      // What someone asked for only makes room for as many new events.
      setFeed((current) => ({
        ...current,
        maxEvents: Math.max(MAX_KEPT_EVENTS, current.events.length),
      }));
    }
  }, [cameraId, label, plate, pageSize, older]);

  const reload = useCallback(() => {
    setReloads((count) => count + 1);
  }, []);

  // A failed load leaves the events of the previous filter; they do not match.
  const loaded = feed.loaded && !(error && feed.query !== query);
  return {
    events: feed.events,
    older,
    loaded,
    error,
    loadingMore,
    loadMore,
    reload,
  };
}

function olderThan(page: EventPage): OlderEvents | null {
  return page.next_cursor ? { cursor: page.next_cursor } : null;
}

/**
 * Whether the page is scrolled down. New events are held back then, and the
 * oldest must stay as well: somebody may be looking at them.
 */
function isReadingBelow(): boolean {
  return window.scrollY > 0;
}

/**
 * Adds a live event at its time. Cameras differ in speed, so events do not
 * always arrive in order, and loading older ones relies on the order.
 */
function withLive(event: Event, events: Event[]): Event[] {
  if (events.some(({ id }) => id === event.id)) return events;
  const time = Date.parse(event.occurred_at);
  const next = events.findIndex(
    ({ occurred_at }) => Date.parse(occurred_at) <= time,
  );
  return events.toSpliced(next < 0 ? events.length : next, 0, event);
}

/** Drops the oldest events beyond the limit; they can be loaded again. */
function withinLimit(feed: Feed, extra = 0): Feed {
  const limit = feed.maxEvents + extra;
  if (feed.events.length <= limit) return feed;
  const events = feed.events.slice(0, limit);
  const oldest = events.at(-1);
  return {
    ...feed,
    events,
    older: oldest ? { until: oldest.occurred_at } : null,
  };
}

function withoutKnown(events: Event[], known: Event[]): Event[] {
  const ids = new Set(known.map((event) => event.id));
  return events.filter((event) => !ids.has(event.id));
}

/**
 * Keeps the older events that were already loaded when a refetch continues the
 * same list, so that a reconnect does not cut the page short under a reader.
 * It does so only if the last event of the page was shown: a newer one may
 * have just arrived live, after a gap.
 */
function withFirstPage(shown: Feed, query: string, page: EventPage): Feed {
  const last = page.events.at(-1);
  const lastShown = shown.events.findIndex(({ id }) => id === last?.id);
  if (shown.query === query && lastShown >= 0) {
    // Events never change. A new copy of the one that is open would have its
    // picture loaded again.
    const known = new Map(shown.events.map((event) => [event.id, event]));
    const firstPage = page.events.map((event) => known.get(event.id) ?? event);
    return {
      ...shown,
      events: [...firstPage, ...shown.events.slice(lastShown + 1)],
    };
  }
  return {
    query,
    events: page.events,
    older: olderThan(page),
    maxEvents: MAX_KEPT_EVENTS,
    loaded: true,
  };
}
