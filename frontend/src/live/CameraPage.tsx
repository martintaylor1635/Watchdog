import VideocamOffOutlinedIcon from '@mui/icons-material/VideocamOffOutlined';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { Link as RouterLink, useParams } from 'react-router';
import { api } from '../api/client';
import { EmptyState } from '../common/EmptyState';
import { LoadState } from '../common/LoadState';
import { useResource } from '../common/useResource';
import { CameraViewer } from './camera/CameraViewer';

export function CameraPage() {
  const { id } = useParams();
  const cameras = useResource(api.listCameras);
  if (!cameras.data) {
    return (
      <Box sx={{ pt: 'calc(16px + env(safe-area-inset-top))' }}>
        <LoadState error={cameras.error} onRetry={cameras.reload} />
      </Box>
    );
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
  return <CameraViewer camera={camera} cameras={cameras.data} />;
}
