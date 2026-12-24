import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import type { RefObject } from 'react';
import { Link as RouterLink } from 'react-router';
import type { CameraStatus } from '../../api/types';
import { fullscreenStyle } from '../../common/useFullscreen';
import { useIsAdmin } from '../../session/SessionProvider';
import { LANDSCAPE_PHONE, surface, WITH_SIDE_NAV } from '../../theme';
import { StreamCanvas, StreamNotice } from '../StreamPicture';
import type { StreamView } from '../useFrameStream';
import { SPLIT_VIEW } from './layout';
import { ResetZoomButton, StageControls } from './StageControls';
import { useFadingControls } from './useFadingControls';
import { usePictureGestures } from './usePictureGestures';
import { ZoomedPicture } from './ZoomedPicture';

/** What most cameras have, for while there is no picture. */
const USUAL_ASPECT_RATIO = 16 / 9;

interface CameraStageProps {
  /** The element that fills the screen; it stays when the camera changes. */
  stageRef: RefObject<HTMLDivElement | null>;
  camera: { id: string; name: string };
  status: CameraStatus;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  view: StreamView;
  fullscreen: boolean;
  /** The picture has the screen to itself, in full screen or otherwise. */
  immersive: boolean;
  showOverlays: boolean;
  onShowOverlaysChange: (show: boolean) => void;
  onToggleFullscreen: () => void;
  /** Undefined when there is no other camera. */
  onSwitch: ((offset: 1 | -1) => void) | undefined;
}

/** The picture with its gestures and controls, windowed or full screen. */
export function CameraStage({
  stageRef,
  camera,
  status,
  canvasRef,
  view,
  fullscreen,
  immersive,
  showOverlays,
  onShowOverlaysChange,
  onToggleFullscreen,
  onSwitch,
}: CameraStageProps) {
  const pictureRatio = status.state === 'online' ? view.aspectRatio : null;
  const aspectRatio = pictureRatio ?? USUAL_ASPECT_RATIO;
  const controls = useFadingControls(immersive, camera.id);
  const { zoom, zoomed, glides, resetZoom, handlers } = usePictureGestures({
    stageRef,
    aspectRatio,
    cameraId: camera.id,
    wheelZooms: fullscreen,
    onTap: controls.visible ? controls.hide : controls.reveal,
    onSwipe: (direction) => onSwitch?.(direction === 'left' ? 1 : -1),
  });
  return (
    <Box
      ref={stageRef}
      onPointerMove={(event) => {
        if (immersive && event.pointerType === 'mouse') controls.reveal();
      }}
      sx={[
        { overflow: 'hidden', containerType: 'size' },
        fullscreen ? fullscreenStyle : windowedStyle(aspectRatio),
      ]}
    >
      <Box
        {...handlers}
        sx={{
          position: 'absolute',
          inset: 0,
          display: 'grid',
          placeItems: 'center',
          touchAction: zoomed || fullscreen ? 'none' : 'pan-y',
          userSelect: 'none',
          WebkitTouchCallout: 'none',
          cursor: cursorFor(zoomed, controls.visible),
        }}
      >
        <ZoomedPicture zoom={zoom} glides={glides} aspectRatio={aspectRatio}>
          <StreamCanvas
            // A new canvas cannot show the previous camera's last picture.
            key={camera.id}
            canvasRef={canvasRef}
            status={status}
            view={view}
            cameraName={camera.name}
          />
        </ZoomedPicture>
      </Box>
      <Box sx={{ pointerEvents: 'none', '& a': { pointerEvents: 'auto' } }}>
        <StreamNotice
          status={status}
          view={view}
          settingsLink={<CamerasPageLink />}
        />
      </Box>
      <StageControls
        cameraName={camera.name}
        visible={controls.visible}
        fullscreen={fullscreen}
        immersive={immersive}
        hasOverlays={status.state === 'online'}
        showOverlays={showOverlays}
        onShowOverlaysChange={onShowOverlaysChange}
        onToggleFullscreen={onToggleFullscreen}
        onSwitch={onSwitch}
        onUse={controls.reveal}
      />
      {zoomed && <ResetZoomButton scale={zoom.scale} onClick={resetZoom} />}
    </Box>
  );
}

function windowedStyle(aspectRatio: number) {
  return {
    bgcolor: surface.picture,
    position: 'sticky',
    // Under the page header, which stays in view on phones only.
    top: 'calc(56px + env(safe-area-inset-top))',
    zIndex: 1,
    width: '100%',
    aspectRatio,
    minHeight: 200,
    // Leaves room for the details under an upright picture.
    maxHeight: '52dvh',
    [WITH_SIDE_NAV]: { top: 0 },
    [LANDSCAPE_PHONE]: {
      position: 'relative',
      aspectRatio: 'auto',
      height: '100dvh',
      maxHeight: 'none',
      bgcolor: 'common.black',
    },
    [SPLIT_VIEW]: {
      position: 'relative',
      aspectRatio: 'auto',
      flex: 1,
      maxHeight: 'none',
    },
  } as const;
}

function cursorFor(zoomed: boolean, controlsVisible: boolean): string {
  if (!controlsVisible) return 'none';
  return zoomed ? 'grab' : 'default';
}

function CamerasPageLink() {
  const isAdmin = useIsAdmin();
  if (!isAdmin) return null;
  return (
    <Button
      component={RouterLink}
      to="/cameras"
      variant="outlined"
      sx={{
        mt: 0.5,
        color: 'common.white',
        borderColor: 'rgba(255, 255, 255, 0.4)',
      }}
    >
      Open Cameras page
    </Button>
  );
}
