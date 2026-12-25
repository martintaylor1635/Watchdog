import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import ZoomOutMapIcon from '@mui/icons-material/ZoomOutMap';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useNavigate } from 'react-router';
import { PictureButton } from '../../common/PictureButton';
import { surface, TOUCH_TARGET } from '../../theme';
import { OverlayToggle } from '../OverlayToggle';

/** Clear of rounded corners, notches and the home indicator. */
const edge = {
  top: 'max(8px, env(safe-area-inset-top))',
  right: 'max(8px, env(safe-area-inset-right))',
  bottom: 'max(8px, env(safe-area-inset-bottom))',
  left: 'max(8px, env(safe-area-inset-left))',
} as const;

interface StageControlsProps {
  cameraName: string;
  visible: boolean;
  fullscreen: boolean;
  /** The picture has the screen to itself, so nothing else shows the name. */
  immersive: boolean;
  /** Whether there can be a picture that has something drawn over it. */
  hasOverlays: boolean;
  showOverlays: boolean;
  onShowOverlaysChange: (show: boolean) => void;
  onToggleFullscreen: () => void;
  /** Undefined when there is no other camera. */
  onSwitch: ((offset: 1 | -1) => void) | undefined;
  /** Called when a control is pressed, to keep them shown. */
  onUse: () => void;
}

/** The buttons over the picture. */
export function StageControls({
  cameraName,
  visible,
  fullscreen,
  immersive,
  hasOverlays,
  showOverlays,
  onShowOverlaysChange,
  onToggleFullscreen,
  onSwitch,
  onUse,
}: StageControlsProps) {
  return (
    <Box
      onPointerDown={onUse}
      sx={{
        opacity: visible ? 1 : 0,
        transition: 'opacity 200ms',
        // Everywhere but on the buttons, gestures are for the picture.
        pointerEvents: 'none',
        '& button': { pointerEvents: visible ? 'auto' : 'none' },
        // Somebody who moves through the buttons by keyboard must see them.
        '&:has(:focus-visible)': { opacity: 1 },
        '& button:focus-visible': { outlineColor: 'white' },
      }}
    >
      {immersive && (
        <CameraName name={cameraName} showBackButton={!fullscreen} />
      )}
      {immersive && onSwitch && <SwitchButtons onSwitch={onSwitch} />}
      <Box
        sx={{
          position: 'absolute',
          right: edge.right,
          bottom: edge.bottom,
          display: 'flex',
          gap: 1,
        }}
      >
        {hasOverlays && (
          <OverlayToggle
            checked={showOverlays}
            onChange={onShowOverlaysChange}
          />
        )}
        <PictureButton
          label={fullscreen ? 'Exit full screen' : 'Full screen'}
          onClick={onToggleFullscreen}
        >
          {fullscreen ? <FullscreenExitIcon /> : <FullscreenIcon />}
        </PictureButton>
      </Box>
    </Box>
  );
}

function CameraName({
  name,
  showBackButton,
}: {
  name: string;
  showBackButton: boolean;
}) {
  const navigate = useNavigate();
  return (
    <Box
      sx={{
        position: 'absolute',
        top: edge.top,
        left: edge.left,
        right: edge.right,
        display: 'flex',
        gap: 1,
      }}
    >
      {showBackButton && (
        <PictureButton
          label="Back to all cameras"
          onClick={() => void navigate('/')}
        >
          <ArrowBackIcon />
        </PictureButton>
      )}
      <Typography
        variant="subtitle1"
        component="h1"
        noWrap
        sx={{
          px: 1.5,
          lineHeight: `${TOUCH_TARGET}px`,
          color: 'common.white',
          bgcolor: surface.overPicture,
          backdropFilter: 'blur(8px)',
          borderRadius: '8px',
        }}
      >
        {name}
      </Typography>
    </Box>
  );
}

function SwitchButtons({ onSwitch }: { onSwitch: (offset: 1 | -1) => void }) {
  const halfway = {
    position: 'absolute',
    top: '50%',
    transform: 'translateY(-50%)',
  } as const;
  return (
    <>
      <Box sx={{ ...halfway, left: edge.left }}>
        <PictureButton
          label="Previous camera"
          onClick={() => {
            onSwitch(-1);
          }}
        >
          <ChevronLeftIcon />
        </PictureButton>
      </Box>
      <Box sx={{ ...halfway, right: edge.right }}>
        <PictureButton
          label="Next camera"
          onClick={() => {
            onSwitch(1);
          }}
        >
          <ChevronRightIcon />
        </PictureButton>
      </Box>
    </>
  );
}

/** Does not fade: without it, part of a picture could pass for all of it. */
export function ResetZoomButton({
  scale,
  onClick,
}: {
  scale: number;
  onClick: () => void;
}) {
  return (
    <Button
      aria-label={`Reset zoom, now ${scale.toFixed(1)} times`}
      startIcon={<ZoomOutMapIcon />}
      onClick={onClick}
      sx={{
        position: 'absolute',
        left: edge.left,
        bottom: edge.bottom,
        height: TOUCH_TARGET,
        color: 'common.white',
        bgcolor: surface.overPicture,
        backdropFilter: 'blur(8px)',
        '&:hover': { bgcolor: surface.overPictureHover },
        '&:focus-visible': { outlineColor: 'white' },
      }}
    >
      {scale.toFixed(1)}×
    </Button>
  );
}
