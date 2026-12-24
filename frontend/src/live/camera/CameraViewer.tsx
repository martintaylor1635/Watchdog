import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useEffect, useRef } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router';
import type { CameraState, CameraView } from '../../api/types';
import { CameraStateChip } from '../../common/CameraStateChip';
import { PageHeader } from '../../common/PageHeader';
import { useFullscreen } from '../../common/useFullscreen';
import { useWakeLock } from '../../common/useWakeLock';
import { LANDSCAPE_PHONE } from '../../theme';
import { useCameraStatus } from '../../updates/UpdatesProvider';
import { isLive, useFrameStream } from '../useFrameStream';
import { useShowOverlays } from '../useShowOverlays';
import { CameraDetails } from './CameraDetails';
import { CameraStage } from './CameraStage';
import { CameraStrip } from './CameraStrip';
import { SPLIT_VIEW } from './layout';
import { useViewerKeys } from './useViewerKeys';

interface CameraViewerProps {
  camera: CameraView;
  cameras: readonly CameraView[];
}

/**
 * One camera, large. Do not give this a key per camera: the browser ends full
 * screen when the element that has it goes away.
 */
export function CameraViewer({ camera, cameras }: CameraViewerProps) {
  const navigate = useNavigate();
  const status = useCameraStatus(camera);
  const [showOverlays, setShowOverlays] = useShowOverlays();
  const { canvasRef, view } = useFrameStream(camera.id, showOverlays);
  const stageRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(stageRef);
  const onLandscapePhone = useMediaQuery(LANDSCAPE_PHONE);
  const immersive = fullscreen.active || onLandscapePhone;
  useWakeLock();

  const choices = cameras.filter(
    (choice) => choice.enabled || choice.id === camera.id,
  );
  const hasChoice = choices.length > 1;
  // Ahead of `camera` until the page has rendered, so quick presses add up.
  const targetIdRef = useRef(camera.id);
  useEffect(() => {
    targetIdRef.current = camera.id;
  }, [camera.id]);
  const switchCamera = (offset: 1 | -1) => {
    const from = choices.findIndex(({ id }) => id === targetIdRef.current);
    const next = choices[(from + offset + choices.length) % choices.length];
    if (!next || !hasChoice) return;
    targetIdRef.current = next.id;
    void navigate(`/cameras/${encodeURIComponent(next.id)}`, { replace: true });
  };
  const showPrevious = () => {
    switchCamera(-1);
  };
  const showNext = () => {
    switchCamera(1);
  };
  const toggleFullscreen = fullscreen.active
    ? fullscreen.exit
    : fullscreen.enter;
  useViewerKeys({
    onPrevious: showPrevious,
    onNext: showNext,
    onToggleFullscreen: toggleFullscreen,
  });

  return (
    <Box
      sx={{
        mx: 'calc(-1 * var(--page-gutter))',
        mb: 'calc(-1 * var(--page-gutter))',
        minHeight: 'calc(100dvh - var(--bottom-nav))',
        bgcolor: 'background.paper',
        [SPLIT_VIEW]: {
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) clamp(320px, 24vw, 460px)',
          gridTemplateRows: 'minmax(0, 1fr)',
          height: '100dvh',
        },
      }}
    >
      <Box
        sx={{
          // Without a box of its own, so the picture can stay in view for as
          // long as the details scroll.
          display: 'contents',
          [SPLIT_VIEW]: { display: 'flex', flexDirection: 'column' },
        }}
      >
        {!immersive && (
          <ViewerHeader
            name={camera.name}
            state={status.state}
            hasChoice={hasChoice}
            onPrevious={showPrevious}
            onNext={showNext}
          />
        )}
        <CameraStage
          stageRef={stageRef}
          camera={camera}
          status={status}
          canvasRef={canvasRef}
          view={view}
          fullscreen={fullscreen.active}
          immersive={immersive}
          showOverlays={showOverlays}
          onShowOverlaysChange={setShowOverlays}
          onToggleFullscreen={toggleFullscreen}
          onSwitch={hasChoice ? switchCamera : undefined}
        />
        {hasChoice && !fullscreen.active && (
          <CameraStrip cameras={choices} currentId={camera.id} />
        )}
      </Box>
      <CameraDetails
        camera={camera}
        liveView={isLive(status, view) ? view : null}
        covered={fullscreen.active}
      />
    </Box>
  );
}

interface ViewerHeaderProps {
  name: string;
  state: CameraState;
  hasChoice: boolean;
  onPrevious: () => void;
  onNext: () => void;
}

function ViewerHeader({
  name,
  state,
  hasChoice,
  onPrevious,
  onNext,
}: ViewerHeaderProps) {
  return (
    <Box
      sx={{
        display: 'contents',
        '& > header': { px: 'var(--page-gutter)', mx: 0 },
      }}
    >
      <PageHeader
        title={name}
        leading={
          <IconButton
            component={RouterLink}
            to="/"
            aria-label="Back to all cameras"
            edge="start"
          >
            <ArrowBackIcon />
          </IconButton>
        }
        detail={<CameraStateChip state={state} />}
        actions={
          hasChoice && (
            // Elsewhere the strip and swipes are closer to the thumb.
            <Box sx={{ display: 'none', [SPLIT_VIEW]: { display: 'flex' } }}>
              <IconButton
                aria-label="Previous camera"
                title="Previous camera (left arrow key)"
                onClick={onPrevious}
              >
                <ChevronLeftIcon />
              </IconButton>
              <IconButton
                aria-label="Next camera"
                title="Next camera (right arrow key)"
                onClick={onNext}
              >
                <ChevronRightIcon />
              </IconButton>
            </Box>
          )
        }
      />
    </Box>
  );
}
