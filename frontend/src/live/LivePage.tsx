import AddIcon from '@mui/icons-material/Add';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import GridViewOutlinedIcon from '@mui/icons-material/GridViewOutlined';
import VideocamOffOutlinedIcon from '@mui/icons-material/VideocamOffOutlined';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useRef } from 'react';
import { Link as RouterLink } from 'react-router';
import { api } from '../api/client';
import type { CameraView } from '../api/types';
import { ADD_CAMERA_PARAM } from '../cameras/CamerasPage';
import { EmptyState } from '../common/EmptyState';
import { LoadState } from '../common/LoadState';
import { PageHeader } from '../common/PageHeader';
import { PictureButton } from '../common/PictureButton';
import { useFullscreen } from '../common/useFullscreen';
import { useResource } from '../common/useResource';
import { useIsAdmin } from '../session/SessionProvider';
import { theme } from '../theme';
import { newestStatus, useUpdates } from '../updates/UpdatesProvider';
import { CameraWall } from './CameraWall';
import { OverlayToggle } from './OverlayToggle';
import { useShowOverlays } from './useShowOverlays';
import { useStoredSwitch } from './useStoredSwitch';

export function LivePage() {
  const cameras = useResource(api.listCameras);
  const enabled = cameras.data?.filter((camera) => camera.enabled) ?? [];
  if (enabled.length > 0) return <LiveWall cameras={enabled} />;
  return (
    <>
      <PageHeader title="Live" />
      {!cameras.data ? (
        <LoadState error={cameras.error} onRetry={cameras.reload} />
      ) : cameras.data.length === 0 ? (
        <NoCameras />
      ) : (
        <AllCamerasDisabled />
      )}
    </>
  );
}

function LiveWall({ cameras }: { cameras: readonly CameraView[] }) {
  const [showOverlays, setShowOverlays] = useShowOverlays();
  const [compact, setCompact] = useStoredSwitch('watchdog.compactTiles', false);
  const isPhone = useMediaQuery(theme.breakpoints.down('sm'));
  const canBeCompact = isPhone && cameras.length > 1;
  const wallRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(wallRef);
  return (
    <>
      <PageHeader
        title="Live"
        detail={<OnlineSummary cameras={cameras} />}
        actions={
          <Box sx={headerControlsStyle}>
            {canBeCompact && (
              <PictureButton
                label="Two cameras per row"
                pressed={compact}
                onClick={() => {
                  setCompact(!compact);
                }}
              >
                <GridViewOutlinedIcon />
              </PictureButton>
            )}
            <OverlayToggle checked={showOverlays} onChange={setShowOverlays} />
            <PictureButton label="Full screen" onClick={fullscreen.enter}>
              <FullscreenIcon />
            </PictureButton>
          </Box>
        }
      />
      <CameraWall
        wallRef={wallRef}
        cameras={cameras}
        showOverlays={showOverlays}
        phoneColumns={isPhone ? (canBeCompact && compact ? 2 : 1) : null}
        fullscreen={fullscreen.active}
        onExitFullscreen={fullscreen.exit}
      />
    </>
  );
}

/** Picture buttons are made to lie on pictures; the header is light. */
const headerControlsStyle = {
  display: 'flex',
  gap: 0.5,
  '& button': {
    color: 'text.primary',
    bgcolor: 'transparent',
    '&:hover': { bgcolor: 'action.hover' },
    '&[aria-pressed="true"]': { bgcolor: 'action.selected' },
    '&[aria-pressed="false"]': { color: 'text.secondary' },
  },
} as const;

/** Says how many cameras work, once one of them does not. */
function OnlineSummary({ cameras }: { cameras: readonly CameraView[] }) {
  const updates = useUpdates();
  const online = cameras.filter(
    (camera) => newestStatus(camera, updates).state === 'online',
  ).length;
  if (online === cameras.length) return null;
  return (
    <Typography
      variant="body2"
      noWrap
      title="Cameras online"
      sx={{ flexShrink: 0, color: 'text.secondary' }}
    >
      {online}/{cameras.length}
      {/* The phone header has no room for the word next to its buttons. */}
      <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
        {' online'}
      </Box>
    </Typography>
  );
}

function NoCameras() {
  const isAdmin = useIsAdmin();
  if (!isAdmin) {
    return (
      <EmptyState
        icon={<VideocamOutlinedIcon />}
        title="No cameras yet"
        description="Cameras appear here once an administrator adds them."
      />
    );
  }
  return (
    <EmptyState
      icon={<VideocamOutlinedIcon />}
      title="No cameras yet"
      description="Add a camera and its live picture, with everything it detects, appears here."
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

function AllCamerasDisabled() {
  const isAdmin = useIsAdmin();
  return (
    <EmptyState
      icon={<VideocamOffOutlinedIcon />}
      title="All cameras are disabled"
      description={
        isAdmin
          ? 'Enable a camera to watch it here.'
          : 'An administrator has switched them off.'
      }
      action={
        isAdmin && (
          <Button component={RouterLink} to="/cameras" variant="contained">
            Manage cameras
          </Button>
        )
      }
    />
  );
}
