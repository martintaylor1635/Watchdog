import Box from '@mui/material/Box';
import CardActionArea from '@mui/material/CardActionArea';
import Typography from '@mui/material/Typography';
import { useRef } from 'react';
import { Link as RouterLink } from 'react-router';
import type { CameraStatus, CameraView } from '../api/types';
import { surface } from '../theme';
import { useCameraStatus } from '../updates/UpdatesProvider';
import { StreamPicture } from './StreamPicture';
import { isLive, useFrameStream, type StreamView } from './useFrameStream';
import { useOnScreen } from './useOnScreen';

interface CameraTileProps {
  camera: CameraView;
  showOverlays: boolean;
  rounded: boolean;
}

/** One picture on the live wall; opens the large view when pressed. */
export function CameraTile({ camera, showOverlays, rounded }: CameraTileProps) {
  const tileRef = useRef<HTMLAnchorElement>(null);
  const onScreen = useOnScreen(tileRef);
  const status = useCameraStatus(camera);
  const { canvasRef, view } = useFrameStream(
    camera.id,
    showOverlays,
    !onScreen,
  );
  const state = describeState(status, view);
  return (
    <CardActionArea
      component={RouterLink}
      ref={tileRef}
      to={`/cameras/${encodeURIComponent(camera.id)}`}
      aria-label={`${camera.name}, ${state.text}. Open large view`}
      sx={{
        position: 'relative',
        containerType: 'inline-size',
        borderRadius: rounded ? 1 : 0,
        overflow: 'hidden',
        // Outside, the ring would be cut off by the window or the next tile.
        ...(!rounded && {
          '&:focus-visible': { outline: 'none' },
          '&:focus-visible::after': {
            content: '""',
            position: 'absolute',
            inset: 0,
            boxShadow: 'inset 0 0 0 3px white, inset 0 0 0 5px black',
          },
        }),
      }}
    >
      <StreamPicture
        canvasRef={canvasRef}
        status={status}
        view={view}
        cameraName={camera.name}
      />
      <TileLabel
        name={camera.name}
        dotColor={state.dotColor}
        fps={isLive(status, view) ? view.fps : null}
      />
    </CardActionArea>
  );
}

/** The state colours of the theme are too dark on top of a picture. */
const dotColor = {
  live: '#3ecf8e',
  waiting: '#f5b84b',
  failed: '#ff6f6b',
} as const;

function describeState(status: CameraStatus, view: StreamView) {
  if (view.gone) return { text: 'removed', dotColor: dotColor.failed };
  if (status.state === 'error') {
    return { text: 'error', dotColor: dotColor.failed };
  }
  if (status.state !== 'online') {
    return { text: status.state, dotColor: dotColor.waiting };
  }
  if (view.stalledSeconds !== null) {
    return { text: 'online but no picture', dotColor: dotColor.waiting };
  }
  return {
    text: 'online',
    dotColor: isLive(status, view) ? dotColor.live : dotColor.waiting,
  };
}

/** Tiles of about half a phone's width. */
const SMALL_TILE = '@container (max-width: 260px)';
/** Tiles on big screens, which people watch from further away. */
const LARGE_TILE = '@container (min-width: 700px)';

interface TileLabelProps {
  name: string;
  dotColor: string;
  /** Null while the picture is not live. */
  fps: number | null;
}

function TileLabel({ name, dotColor, fps }: TileLabelProps) {
  return (
    <Box
      sx={{
        position: 'absolute',
        left: 8,
        bottom: 8,
        maxWidth: 'calc(100% - 16px)',
        display: 'flex',
        alignItems: 'center',
        gap: 0.75,
        px: 1,
        py: 0.5,
        borderRadius: '6px',
        typography: 'body2',
        color: 'common.white',
        bgcolor: surface.overPicture,
        '&::before': {
          content: '""',
          flexShrink: 0,
          width: 7,
          height: 7,
          borderRadius: '50%',
          bgcolor: dotColor,
        },
        [SMALL_TILE]: {
          left: 4,
          bottom: 4,
          px: 0.75,
          py: 0.25,
          typography: 'caption',
        },
        [LARGE_TILE]: { typography: 'subtitle1' },
      }}
    >
      <Typography variant="inherit" noWrap sx={{ fontWeight: 550 }}>
        {name}
      </Typography>
      {fps !== null && (
        <Typography
          variant="caption"
          noWrap
          sx={{ flexShrink: 0, [SMALL_TILE]: { display: 'none' } }}
        >
          {Math.round(fps)} fps
        </Typography>
      )}
    </Box>
  );
}
