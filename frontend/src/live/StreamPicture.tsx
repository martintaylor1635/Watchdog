import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlineOutlined';
import VideocamOffOutlinedIcon from '@mui/icons-material/VideocamOffOutlined';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Typography from '@mui/material/Typography';
import type { ReactNode, RefObject } from 'react';
import type { CameraStatus } from '../api/types';
import type { StreamView } from './useFrameStream';

interface Notice {
  icon: ReactNode;
  text: string;
  detail?: string | null;
  /** Keep the last picture visible, dimmed, behind the notice. */
  keepPicture: boolean;
}

/** Why the picture is not live, or null when it is. */
function noticeFor(status: CameraStatus, view: StreamView): Notice | null {
  const spinner = <CircularProgress size={28} color="inherit" />;
  if (view.gone) {
    return {
      icon: <VideocamOffOutlinedIcon />,
      text: 'This camera was removed',
      keepPicture: false,
    };
  }
  switch (status.state) {
    case 'disabled':
      return {
        icon: <VideocamOffOutlinedIcon />,
        text: 'Camera disabled',
        detail: 'Enable it on the Cameras page to watch it.',
        keepPicture: false,
      };
    case 'error':
      return {
        icon: <ErrorOutlineIcon color="error" />,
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
          icon: <ErrorOutlineIcon color="warning" />,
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
export function StreamPicture({
  canvasRef,
  status,
  view,
  cameraName,
}: StreamPictureProps) {
  const notice = noticeFor(status, view);
  return (
    <Box
      sx={{
        position: 'relative',
        aspectRatio: '16 / 9',
        width: '100%',
        bgcolor: 'common.black',
        overflow: 'hidden',
      }}
    >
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
          filter: notice ? 'grayscale(1) brightness(0.4)' : 'none',
        }}
      />
      {notice && (
        <Box
          role="status"
          sx={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1,
            p: 2,
            textAlign: 'center',
            color: 'text.secondary',
            '& > svg': { fontSize: 36 },
          }}
        >
          {notice.icon}
          <Typography color="text.primary">{notice.text}</Typography>
          {notice.detail && (
            <Typography
              variant="body2"
              sx={{ maxWidth: 360, wordBreak: 'break-word' }}
            >
              {notice.detail}
            </Typography>
          )}
        </Box>
      )}
    </Box>
  );
}
