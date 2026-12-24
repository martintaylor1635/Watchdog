import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import VideocamOffOutlinedIcon from '@mui/icons-material/VideocamOffOutlined';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';
import { Link as RouterLink, useParams } from 'react-router';
import { api } from '../api/client';
import type { CameraState, CameraView } from '../api/types';
import { CameraStateChip } from '../common/CameraStateChip';
import { EmptyState } from '../common/EmptyState';
import { LoadState } from '../common/LoadState';
import { useResource } from '../common/useResource';
import { useCameraStatus } from '../updates/UpdatesProvider';
import { DetectionList } from './DetectionList';
import { OverlaySwitch } from './OverlaySwitch';
import { RecentEvents } from './RecentEvents';
import { StreamPicture } from './StreamPicture';
import { isLive, useFrameStream, type StreamView } from './useFrameStream';
import { useShowOverlays } from './useShowOverlays';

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
  const liveView = isLive(status, view) ? view : null;
  return (
    <>
      <CameraHeader
        name={camera.name}
        state={status.state}
        liveView={liveView}
        actions={
          <OverlaySwitch checked={showOverlays} onChange={setShowOverlays} />
        }
      />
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
            <DetectionList detections={liveView?.detections ?? []} />
          </section>
          <RecentEvents camera={camera} />
        </Stack>
      </Box>
    </>
  );
}

interface CameraHeaderProps {
  name: string;
  state: CameraState;
  /** Null while the picture is not live, which hides its figures. */
  liveView: StreamView | null;
  actions: ReactNode;
}

function CameraHeader({ name, state, liveView, actions }: CameraHeaderProps) {
  return (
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
        {name}
      </Typography>
      <CameraStateChip state={state} />
      {liveView && liveView.fps !== null && liveView.inferenceMs !== null && (
        <Typography variant="body2" color="text.secondary">
          {liveView.fps.toFixed(1)} fps · {Math.round(liveView.inferenceMs)} ms
          detection
        </Typography>
      )}
      <Box sx={{ flex: 1 }} />
      {actions}
    </Stack>
  );
}
