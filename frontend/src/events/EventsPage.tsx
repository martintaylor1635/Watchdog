import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { startTransition, useOptimistic } from 'react';
import { useSearchParams, Link as RouterLink } from 'react-router';
import { api } from '../api/client';
import { EmptyState } from '../common/EmptyState';
import { LoadState } from '../common/LoadState';
import { PageHeader } from '../common/PageHeader';
import { useResource } from '../common/useResource';
import { TOUCH_TARGET, WITH_SIDE_NAV } from '../theme';
import { EventFilters } from './EventFilters';
import { noFilter, type EventFilter } from './eventFilter';
import { EventTimeline } from './EventTimeline';
import { TimelineSkeleton } from './TimelineSkeleton';
import { useEventFeed } from './useEventFeed';
import { useIsAdmin } from '../session/SessionProvider';
import { useHeldBackEvents } from './useHeldBackEvents';

const PAGE_SIZE = 50;

/** Filters live in the URL so a filtered list can be bookmarked or linked. */
function filterFrom(params: URLSearchParams): EventFilter {
  return {
    cameraId: params.get('camera') ?? '',
    label: params.get('label') ?? '',
    plate: params.get('plate') ?? '',
  };
}

function paramsFrom(filter: EventFilter): Record<string, string> {
  const params: Record<string, string> = {};
  if (filter.cameraId) params.camera = filter.cameraId;
  if (filter.label) params.label = filter.label;
  if (filter.plate) params.plate = filter.plate;
  return params;
}

export function EventsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  // The router updates the URL in a transition. The fields must not wait for
  // it, or they would lose letters that are typed meanwhile.
  const [filter, showFilter] = useOptimistic(filterFrom(searchParams));
  const cameras = useResource(api.listCameras);
  const feed = useEventFeed(filter, PAGE_SIZE);
  const { shown, heldBack } = useHeldBackEvents(feed.events);
  const filtered = Boolean(filter.cameraId || filter.label || filter.plate);
  const setFilter = (next: EventFilter) => {
    startTransition(() => {
      showFilter(next);
      setSearchParams(paramsFrom(next), { replace: true });
    });
  };

  return (
    <>
      <PageHeader title="Events" />
      <EventFilters
        filter={filter}
        cameras={cameras.data ?? []}
        onChange={setFilter}
      />
      {heldBack > 0 && <NewEventsButton count={heldBack} />}
      {!feed.loaded ? (
        feed.error ? (
          <LoadState error={feed.error} onRetry={feed.reload} />
        ) : (
          <TimelineSkeleton />
        )
      ) : feed.events.length === 0 ? (
        <NoEvents
          filtered={filtered}
          onClearFilters={() => {
            setFilter(noFilter);
          }}
        />
      ) : (
        <>
          <EventTimeline events={shown} />
          <Box sx={{ display: 'grid', justifyItems: 'center', gap: 2, py: 3 }}>
            {feed.error && <Alert severity="error">{feed.error}</Alert>}
            {feed.nextCursor && (
              <Button
                variant="outlined"
                loading={feed.loadingMore}
                onClick={() => void feed.loadMore()}
                sx={{ minHeight: TOUCH_TARGET, bgcolor: 'background.paper' }}
              >
                Load older events
              </Button>
            )}
          </Box>
        </>
      )}
    </>
  );
}

/** Floats over the list; going back to the top shows what was held back. */
function NewEventsButton({ count }: { count: number }) {
  return (
    <Box
      sx={{
        position: 'fixed',
        zIndex: 'fab',
        top: 'calc(64px + env(safe-area-inset-top))',
        left: 'var(--side-nav)',
        right: 0,
        display: 'grid',
        justifyItems: 'center',
        pointerEvents: 'none',
        [WITH_SIDE_NAV]: { top: 12 },
      }}
    >
      <Button
        variant="contained"
        startIcon={<ArrowUpwardIcon />}
        onClick={() => {
          window.scrollTo({ top: 0 });
        }}
        sx={{
          minHeight: TOUCH_TARGET,
          borderRadius: `${TOUCH_TARGET / 2}px`,
          boxShadow: 4,
          pointerEvents: 'auto',
        }}
      >
        {count === 1 ? '1 new event' : `${count} new events`}
      </Button>
    </Box>
  );
}

interface NoEventsProps {
  filtered: boolean;
  onClearFilters: () => void;
}

function NoEvents({ filtered, onClearFilters }: NoEventsProps) {
  const isAdmin = useIsAdmin();
  if (filtered) {
    return (
      <EmptyState
        icon={<EventNoteOutlinedIcon />}
        title="No events match"
        description="New events that match appear here as they happen."
        action={
          <Button variant="outlined" onClick={onClearFilters}>
            Clear filters
          </Button>
        }
      />
    );
  }
  return (
    <EmptyState
      icon={<EventNoteOutlinedIcon />}
      title="No events yet"
      description="An event is recorded when a detection matches an alert rule. They appear here as they happen."
      action={
        isAdmin && (
          <Button component={RouterLink} to="/rules" variant="contained">
            Set up alert rules
          </Button>
        )
      }
    />
  );
}
