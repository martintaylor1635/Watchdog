import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import { useEffect, useRef } from 'react';
import { Link as RouterLink } from 'react-router';
import type { CameraView } from '../../api/types';
import { TOUCH_TARGET } from '../../theme';
import { useCameraStatus } from '../../updates/UpdatesProvider';

interface CameraStripProps {
  cameras: readonly CameraView[];
  currentId: string;
}

/** Every camera to choose from, in one row that scrolls sideways. */
export function CameraStrip({ cameras, currentId }: CameraStripProps) {
  const stripRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const strip = stripRef.current;
    const link = strip?.querySelector<HTMLElement>('[aria-current]');
    if (!strip || !link) return;
    // Not scrollIntoView, which would move the page as well.
    strip.scrollTo({
      left: link.offsetLeft - (strip.clientWidth - link.offsetWidth) / 2,
    });
  }, [currentId]);
  return (
    <Box
      component="nav"
      ref={stripRef}
      aria-label="Choose a camera"
      sx={{
        position: 'relative',
        flexShrink: 0,
        display: 'flex',
        gap: 1,
        px: 'var(--page-gutter)',
        py: 1.25,
        bgcolor: 'background.default',
        overflowX: 'auto',
        scrollbarWidth: 'none',
        '@media (pointer: fine)': { scrollbarWidth: 'thin' },
      }}
    >
      {cameras.map((camera) => (
        <CameraLink
          key={camera.id}
          camera={camera}
          current={camera.id === currentId}
        />
      ))}
    </Box>
  );
}

const problemColor = {
  online: null,
  connecting: 'warning.main',
  error: 'error.main',
  disabled: 'text.secondary',
} as const;

function CameraLink({
  camera,
  current,
}: {
  camera: CameraView;
  current: boolean;
}) {
  const { state } = useCameraStatus(camera);
  const color = problemColor[state];
  return (
    <ButtonBase
      component={RouterLink}
      to={`/cameras/${encodeURIComponent(camera.id)}`}
      // Going back leads to the live view, not through every camera seen.
      replace
      aria-current={current ? 'page' : undefined}
      aria-label={color ? `${camera.name}, ${state}` : camera.name}
      sx={{
        flexShrink: 0,
        gap: 1,
        minHeight: TOUCH_TARGET,
        px: 1.75,
        typography: 'subtitle2',
        bgcolor: 'background.paper',
        border: 1,
        borderColor: 'divider',
        borderRadius: '8px',
        '&:hover': { borderColor: 'text.secondary' },
        '&[aria-current]': {
          color: 'primary.contrastText',
          bgcolor: 'primary.main',
          borderColor: 'primary.main',
        },
      }}
    >
      {color && (
        <Box
          component="span"
          sx={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            bgcolor: current ? 'currentColor' : color,
          }}
        />
      )}
      {camera.name}
    </ButtonBase>
  );
}
