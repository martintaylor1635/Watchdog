import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { useSearchParams, Link as RouterLink } from 'react-router';
import { api } from '../api/client';
import { EmptyState } from '../common/EmptyState';
import { LoadState } from '../common/LoadState';
import { PageHeader } from '../common/PageHeader';
import { useResource } from '../common/useResource';
import { EventFilters } from './EventFilters';
import { EventList } from './EventList';
import { noFilter, type EventFilter } from './eventFilter';
import { useEventFeed } from './useEventFeed';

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
  const filter = filterFrom(searchParams);
  const cameras = useResource(api.listCameras);
  const feed = useEventFeed(filter, PAGE_SIZE);
  const filtered = Boolean(filter.cameraId || filter.label || filter.plate);
  const setFilter = (next: EventFilter) => {
    setSearchParams(paramsFrom(next), { replace: true });
  };

  return (
    <>
      <PageHeader title="Events" />
      <EventFilters
        filter={filter}
        cameras={cameras.data ?? []}
        onChange={setFilter}
      />
      {!feed.loaded ? (
        <LoadState error={feed.error} onRetry={feed.reload} />
      ) : feed.events.length === 0 ? (
        <NoEvents
          filtered={filtered}
          onClearFilters={() => {
            setFilter(noFilter);
          }}
        />
      ) : (
        <>
          <Paper variant="outlined">
            <EventList events={feed.events} showCamera={!filter.cameraId} />
          </Paper>
          <Box sx={{ display: 'grid', justifyItems: 'center', gap: 1, py: 2 }}>
            {feed.error && <Alert severity="error">{feed.error}</Alert>}
            {feed.nextCursor && (
              <Button
                disabled={feed.loadingMore}
                onClick={() => void feed.loadMore()}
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

interface NoEventsProps {
  filtered: boolean;
  onClearFilters: () => void;
}

function NoEvents({ filtered, onClearFilters }: NoEventsProps) {
  if (filtered) {
    return (
      <EmptyState
        icon={<EventNoteOutlinedIcon />}
        title="No events match"
        description="New events that match appear here as they happen."
        action={<Button onClick={onClearFilters}>Clear filters</Button>}
      />
    );
  }
  return (
    <EmptyState
      icon={<EventNoteOutlinedIcon />}
      title="No events yet"
      description="An event is recorded when a detection matches an alert rule. They appear here as they happen."
      action={
        <Button component={RouterLink} to="/rules" variant="contained">
          Set up alert rules
        </Button>
      }
    />
  );
}
