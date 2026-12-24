import AddIcon from '@mui/icons-material/Add';
import VideocamOffOutlinedIcon from '@mui/icons-material/VideocamOffOutlined';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { Link as RouterLink } from 'react-router';
import { api } from '../api/client';
import { ADD_CAMERA_PARAM } from '../cameras/CamerasPage';
import { EmptyState } from '../common/EmptyState';
import { LoadState } from '../common/LoadState';
import { PageHeader } from '../common/PageHeader';
import { useResource } from '../common/useResource';
import { CameraTile } from './CameraTile';
import { OverlaySwitch } from './OverlaySwitch';
import { useShowOverlays } from './useShowOverlays';

export function LivePage() {
  const cameras = useResource(api.listCameras);
  const [showOverlays, setShowOverlays] = useShowOverlays();
  if (!cameras.data) {
    return <LoadState error={cameras.error} onRetry={cameras.reload} />;
  }
  if (cameras.data.length === 0) {
    return (
      <EmptyState
        icon={<VideocamOutlinedIcon />}
        title="No cameras yet"
        description="Add an RTSP camera and its live picture, with everything it detects, appears here."
        action={
          <Button
            component={RouterLink}
            to={`/cameras?${ADD_CAMERA_PARAM}`}
            variant="contained"
            startIcon={<AddIcon />}
          >
            Add camera
          </Button>
        }
      />
    );
  }
  const enabled = cameras.data.filter((camera) => camera.enabled);
  if (enabled.length === 0) {
    return (
      <EmptyState
        icon={<VideocamOffOutlinedIcon />}
        title="All cameras are disabled"
        description="Enable a camera to watch it here."
        action={
          <Button component={RouterLink} to="/cameras" variant="contained">
            Manage cameras
          </Button>
        }
      />
    );
  }
  return (
    <>
      <PageHeader
        title="Live"
        actions={
          <OverlaySwitch checked={showOverlays} onChange={setShowOverlays} />
        }
      />
      <Box
        sx={{
          display: 'grid',
          gap: 1,
          // One camera fills the window without growing taller than it.
          maxWidth:
            enabled.length === 1
              ? 'max(380px, calc((100vh - 170px) * 16 / 9))'
              : 'none',
          gridTemplateColumns:
            'repeat(auto-fit, minmax(min(100%, 380px), 1fr))',
        }}
      >
        {enabled.map((camera) => (
          <CameraTile
            key={camera.id}
            camera={camera}
            showOverlays={showOverlays}
          />
        ))}
      </Box>
    </>
  );
}
