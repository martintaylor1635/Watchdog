import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import VideocamOffOutlinedIcon from '@mui/icons-material/VideocamOffOutlined';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { Link as RouterLink, useParams } from 'react-router';
import { api } from '../api/client';
import type { CameraView } from '../api/types';
import { CameraStateChip } from '../common/CameraStateChip';
import { EmptyState } from '../common/EmptyState';
import { LoadState } from '../common/LoadState';
import { useResource } from '../common/useResource';
import { EventList } from '../events/EventList';
import { useEventFeed } from '../events/useEventFeed';
import { useCameraStatus } from '../updates/UpdatesProvider';
import { DetectionList } from './DetectionList';
import { OverlaySwitch } from './OverlaySwitch';
import { StreamPicture } from './StreamPicture';
import { useFrameStream } from './useFrameStream';
import { useShowOverlays } from './useShowOverlays';

const RECENT_EVENTS = 10;

export function CameraPage() {
  const { id } = useParams();
  const cameras = useResource(api.listCameras);
  if (!cameras.data) {
    return <LoadState error={cameras.error} onRetry={cameras.reload} />;
  }
  const camera = cameras.data.find((candidate) => candidate.id === id);
  if (!camera) {
    return (
      <EmptyState
        icon={<VideocamOffOutlinedIcon />}
        title="Camera not found"
        description="It may have been deleted."
        action={
          <Button component={RouterLink} to="/" variant="contained">
            Back to live view
          </Button>
        }
      />
    );
  }
  return <SingleCamera key={camera.id} camera={camera} />;
}

function SingleCamera({ camera }: { camera: CameraView }) {
  const status = useCameraStatus(camera);
  const [showOverlays, setShowOverlays] = useShowOverlays();
  const { canvasRef, view } = useFrameStream(camera.id, showOverlays);
  const live = status.state === 'online' && view.stalledSeconds === null;
  return (
    <>
      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: 'center', mb: 1.5, flexWrap: 'wrap', rowGap: 1 }}
      >
        <IconButton
          component={RouterLink}
          to="/"
          aria-label="Back to all cameras"
        >
          <ArrowBackIcon />
        </IconButton>
        <Typography variant="h5" component="h1" sx={{ mr: 1 }}>
          {camera.name}
        </Typography>
        <CameraStateChip state={status.state} />
        {live && view.fps !== null && view.inferenceMs !== null && (
          <Typography variant="body2" color="text.secondary">
            {view.fps.toFixed(1)} fps · {Math.round(view.inferenceMs)} ms
            detection
          </Typography>
        )}
        <Box sx={{ flex: 1 }} />
        <OverlaySwitch checked={showOverlays} onChange={setShowOverlays} />
      </Stack>
      <Box
        sx={{
          display: 'grid',
          gap: 2,
          gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 360px' },
          alignItems: 'start',
        }}
      >
        <Box sx={{ borderRadius: 1, overflow: 'hidden' }}>
          <StreamPicture
            canvasRef={canvasRef}
            status={status}
            view={view}
            cameraName={camera.name}
          />
        </Box>
        <Stack spacing={2}>
          <section aria-labelledby="in-view-heading">
            <Typography id="in-view-heading" variant="overline" component="h2">
              In view now
            </Typography>
            <DetectionList detections={live ? view.detections : []} />
          </section>
          <RecentEvents camera={camera} />
        </Stack>
      </Box>
    </>
  );
}

function RecentEvents({ camera }: { camera: CameraView }) {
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
