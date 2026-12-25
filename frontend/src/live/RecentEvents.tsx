import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { Link as RouterLink } from 'react-router';
import type { CameraView } from '../api/types';
import { LoadState } from '../common/LoadState';
import { noFilter } from '../events/eventFilter';
import { EventList } from '../events/EventList';
import { useEventFeed } from '../events/useEventFeed';

const RECENT_EVENTS = 10;

/** The camera's latest events, with a link to all of them. */
export function RecentEvents({ camera }: { camera: CameraView }) {
  const feed = useEventFeed(
    { ...noFilter, cameraId: camera.id },
    RECENT_EVENTS,
  );
  const events = feed.events.slice(0, RECENT_EVENTS);
  return (
    <section aria-labelledby="recent-events-heading">
      <Box
        sx={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 1,
          mb: 1,
        }}
      >
        <Typography id="recent-events-heading" variant="h2">
          Recent events
        </Typography>
        {events.length > 0 && (
          <Link
            component={RouterLink}
            to={`/events?camera=${encodeURIComponent(camera.id)}`}
            aria-label={`See all events from ${camera.name}`}
            variant="subtitle2"
            underline="hover"
            // A larger area to press than the text, without moving anything.
            sx={{ p: 1.5, m: -1.5 }}
          >
            See all
          </Link>
        )}
      </Box>
      {!feed.loaded ? (
        <LoadState error={feed.error} onRetry={feed.reload} />
      ) : events.length === 0 ? (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          No events from this camera yet.
        </Typography>
      ) : (
        // Lines the pictures up with the heading.
        <Box sx={{ mx: -1.5 }}>
          <EventList events={events} showCamera={false} />
        </Box>
      )}
    </section>
  );
}
