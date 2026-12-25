import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlineOutlined';
import VideocamOffOutlinedIcon from '@mui/icons-material/VideocamOffOutlined';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import { orange, red } from '@mui/material/colors';
import type { ReactNode, RefObject } from 'react';
import type { CameraStatus } from '../api/types';
import { surface } from '../theme';
import type { StreamView } from './useFrameStream';

interface Notice {
  icon: ReactNode;
  text: string;
  detail?: string | null;
  /** Keep the last picture visible, dimmed, behind the notice. */
  keepPicture: boolean;
}

// The state colours of the theme are too dark for the box around pictures.
const errorIcon = <ErrorOutlineIcon sx={{ color: red[300] }} />;
const warningIcon = <ErrorOutlineIcon sx={{ color: orange[300] }} />;
const offIcon = <VideocamOffOutlinedIcon />;
const spinner = <CircularProgress size="1.75em" color="inherit" />;

/** Why the picture is not live, or null when it is. */
function noticeFor(status: CameraStatus, view: StreamView): Notice | null {
  if (view.gone) {
    return {
      icon: offIcon,
      text: 'This camera was removed',
      keepPicture: false,
    };
  }
  switch (status.state) {
    case 'disabled':
      return {
        icon: offIcon,
        text: 'Camera disabled',
        detail: 'An administrator can enable it on the Cameras page.',
        keepPicture: false,
      };
    case 'error':
      return {
        icon: errorIcon,
        text: 'Camera error',
        detail: status.message,
        keepPicture: false,
      };
    case 'connecting':
      return {
        icon: spinner,
        text: 'Connecting to camera…',
        keepPicture: false,
      };
    case 'online':
      if (!view.hasPicture) {
        return {
          icon: spinner,
          text: 'Waiting for picture…',
          keepPicture: false,
        };
      }
      if (view.stalledSeconds !== null) {
        return {
          icon: warningIcon,
          text: `No picture for ${view.stalledSeconds} s`,
          detail: 'Showing the last frame received.',
          keepPicture: true,
        };
      }
      return null;
  }
}

interface StreamPictureProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  status: CameraStatus;
  view: StreamView;
  cameraName: string;
}

/** The live canvas, replaced or dimmed by a notice when it is not live. */
export function StreamPicture(props: StreamPictureProps) {
  return (
    <Box
      sx={{
        position: 'relative',
        aspectRatio: '16 / 9',
        width: '100%',
        bgcolor: surface.picture,
        overflow: 'hidden',
      }}
    >
      <StreamCanvas {...props} />
      <StreamNotice status={props.status} view={props.view} />
    </Box>
  );
}

/** The picture alone, dimmed or hidden while it is not live. */
export function StreamCanvas({
  canvasRef,
  status,
  view,
  cameraName,
}: StreamPictureProps) {
  const notice = noticeFor(status, view);
  return (
    <Box
      component="canvas"
      ref={canvasRef}
      role="img"
      aria-label={`Live picture of ${cameraName}`}
      sx={{
        display: 'block',
        width: '100%',
        height: '100%',
        visibility: notice && !notice.keepPicture ? 'hidden' : 'visible',
        filter: notice ? 'grayscale(1) brightness(0.35)' : 'none',
      }}
    />
  );
}

interface StreamNoticeProps {
  status: CameraStatus;
  view: StreamView;
  /** Offered when only a change of the camera's settings can help. */
  settingsLink?: ReactNode;
}

const WITH_ROOM_FOR_DETAIL = '@container (min-width: 280px)';

/** Says over the picture why it is not live; nothing while it is. */
export function StreamNotice({
  status,
  view,
  settingsLink,
}: StreamNoticeProps) {
  const notice = noticeFor(status, view);
  if (!notice) return null;
  const needsSettings =
    !view.gone && (status.state === 'disabled' || status.state === 'error');
  return (
    <Box sx={{ position: 'absolute', inset: 0, containerType: 'inline-size' }}>
      <Box
        role="status"
        sx={{
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 0.75,
          p: 1.5,
          textAlign: 'center',
          color: 'common.white',
          typography: 'caption',
          '& > svg': { fontSize: '1.5rem' },
          [WITH_ROOM_FOR_DETAIL]: {
            typography: 'body2',
            '& > svg': { fontSize: '2rem' },
          },
        }}
      >
        {notice.icon}
        <Box
          component="span"
          sx={{
            fontWeight: 550,
            [WITH_ROOM_FOR_DETAIL]: { typography: 'subtitle1' },
          }}
        >
          {notice.text}
        </Box>
        {notice.detail && <NoticeDetail text={notice.detail} />}
        {needsSettings && settingsLink}
      </Box>
    </Box>
  );
}

/** Small tiles have room for what is wrong, but not for the explanation. */
function NoticeDetail({ text }: { text: string }) {
  return (
    <Box
      component="span"
      sx={{
        display: 'none',
        maxWidth: 400,
        overflow: 'hidden',
        overflowWrap: 'anywhere',
        color: 'rgba(255, 255, 255, 0.85)',
        // Three lines, so that a long message cannot push out the rest.
        maxHeight: '4.5em',
        [WITH_ROOM_FOR_DETAIL]: { display: 'block' },
      }}
    >
      {text}
    </Box>
  );
}
