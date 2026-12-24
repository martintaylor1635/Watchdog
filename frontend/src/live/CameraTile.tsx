import Box from '@mui/material/Box';
import CardActionArea from '@mui/material/CardActionArea';
import Typography from '@mui/material/Typography';
import { Link as RouterLink } from 'react-router';
import type { CameraView } from '../api/types';
import { CameraStateChip } from '../common/CameraStateChip';
import { useCameraStatus } from '../updates/UpdatesProvider';
import { StreamPicture } from './StreamPicture';
import { useFrameStream } from './useFrameStream';

interface CameraTileProps {
  camera: CameraView;
  showOverlays: boolean;
}

/** One camera in the live grid; opens the large view when clicked. */
export function CameraTile({ camera, showOverlays }: CameraTileProps) {
  const status = useCameraStatus(camera);
  const { canvasRef, view } = useFrameStream(camera.id, showOverlays);
  const live = status.state === 'online' && view.stalledSeconds === null;
  return (
    <CardActionArea
      component={RouterLink}
      to={`/cameras/${encodeURIComponent(camera.id)}`}
      aria-label={`${camera.name}, ${status.state}. Open large view`}
      sx={{ borderRadius: 1, overflow: 'hidden' }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: 1,
          py: 0.75,
          bgcolor: 'background.paper',
        }}
      >
        <Typography variant="subtitle2" noWrap sx={{ flex: 1 }}>
          {camera.name}
        </Typography>
        {live && view.fps !== null && (
          <Typography variant="caption" color="text.secondary">
            {view.fps.toFixed(1)} fps
          </Typography>
        )}
        <CameraStateChip state={status.state} />
      </Box>
      <StreamPicture
        canvasRef={canvasRef}
        status={status}
        view={view}
        cameraName={camera.name}
      />
    </CardActionArea>
  );
}
