import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { Link as RouterLink } from 'react-router';
import type { CameraView } from '../api/types';
import { LoadState } from '../common/LoadState';
import { EventList } from '../events/EventList';
import { useEventFeed } from '../events/useEventFeed';

const RECENT_EVENTS = 10;

/** The camera's latest events, with a link to all of them. */
export function RecentEvents({ camera }: { camera: CameraView }) {
  const feed = useEventFeed(
    { cameraId: camera.id, label: '', plate: '' },
    RECENT_EVENTS,
  );
  const events = feed.events.slice(0, RECENT_EVENTS);
  return (
    <section aria-labelledby="recent-events-heading">
      <Typography id="recent-events-heading" variant="overline" component="h2">
        Recent events
      </Typography>
      {!feed.loaded ? (
        <LoadState error={feed.error} onRetry={feed.reload} />
      ) : events.length === 0 ? (
        <Typography color="text.secondary">
          No events from this camera yet.
        </Typography>
      ) : (
        <>
          <Paper variant="outlined">
            <EventList events={events} showCamera={false} />
          </Paper>
          <Link
            component={RouterLink}
            to={`/events?camera=${encodeURIComponent(camera.id)}`}
            sx={{ display: 'inline-block', mt: 1 }}
          >
            All events from {camera.name}
          </Link>
        </>
      )}
    </section>
  );
}
