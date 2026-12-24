import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import Box from '@mui/material/Box';
import type { RefObject } from 'react';
import type { CameraView } from '../api/types';
import { PictureButton } from '../common/PictureButton';
import { fullscreenStyle } from '../common/useFullscreen';
import { useWakeLock } from '../common/useWakeLock';
import { CameraTile } from './CameraTile';
import { fullscreenAreaStyle, pageAreaStyle, useWallArea } from './useWallArea';
import { fitWall, scrollWall, type Size, type WallLayout } from './wallLayout';

/** Hairlines where pictures run to the edges, room to breathe on a page. */
const EDGE_TO_EDGE_GAP = 2;
const PAGE_GAP = 8;

interface CameraWallProps {
  wallRef: RefObject<HTMLDivElement | null>;
  cameras: readonly CameraView[];
  showOverlays: boolean;
  /** Set on phones, where people choose; elsewhere the window decides. */
  phoneColumns: number | null;
  fullscreen: boolean;
  onExitFullscreen: () => void;
}

/** All cameras at once, arranged to suit the window. */
export function CameraWall({
  wallRef,
  cameras,
  showOverlays,
  phoneColumns,
  fullscreen,
  onExitFullscreen,
}: CameraWallProps) {
  useWakeLock();
  const { areaRef, area } = useWallArea(wallRef);
  const edgeToEdge = fullscreen || phoneColumns !== null;
  const gap = edgeToEdge ? EDGE_TO_EDGE_GAP : PAGE_GAP;
  const chooseLayout = (available: Size) =>
    phoneColumns === null
      ? fitWall(cameras.length, available, gap, fullscreen)
      : scrollWall(phoneColumns, available, gap);
  return (
    <Box
      ref={wallRef}
      sx={
        fullscreen
          ? fullscreenWallStyle
          : { position: 'relative', mx: edgeToEdge ? TO_WINDOW_EDGE : 0 }
      }
    >
      <Box
        ref={areaRef}
        aria-hidden
        sx={fullscreen ? fullscreenAreaStyle : pageAreaStyle}
      />
      {fullscreen && <ExitFullscreenButton onClick={onExitFullscreen} />}
      {area && (
        <Box
          sx={gridStyle(cameras.length, chooseLayout(area), gap, fullscreen)}
        >
          {cameras.map((camera) => (
            <CameraTile
              key={camera.id}
              camera={camera}
              showOverlays={showOverlays}
              rounded={!edgeToEdge}
            />
          ))}
        </Box>
      )}
    </Box>
  );
}

const TO_WINDOW_EDGE = 'calc(-1 * var(--page-gutter))';

const fullscreenWallStyle = {
  ...fullscreenStyle,
  display: 'flex',
  overflowY: 'auto',
  pt: 'env(safe-area-inset-top)',
  pr: 'env(safe-area-inset-right)',
  pb: 'env(safe-area-inset-bottom)',
  pl: 'env(safe-area-inset-left)',
} as const;

function ExitFullscreenButton({ onClick }: { onClick: () => void }) {
  return (
    <Box
      sx={{
        position: 'fixed',
        zIndex: 1,
        top: 'calc(8px + env(safe-area-inset-top))',
        right: 'calc(8px + env(safe-area-inset-right))',
      }}
    >
      <PictureButton label="Exit full screen" onClick={onClick}>
        <FullscreenExitIcon />
      </PictureButton>
    </Box>
  );
}

/**
 * Each tile spans two half columns, so that an incomplete last row can be
 * centred on a full-screen wall. On the page it lines up with the rest.
 */
function gridStyle(
  count: number,
  layout: WallLayout,
  gap: number,
  fullscreen: boolean,
) {
  const { columns, tileWidth, fits } = layout;
  const inLastRow = count % columns;
  return {
    display: 'grid',
    gap: `${gap}px`,
    width: columns * tileWidth + (columns - 1) * gap,
    flexShrink: 0,
    // Centres in full screen, yet lets a wall that is too tall scroll from its
    // top, which align-items would cut off.
    m: 'auto',
    gridTemplateColumns: `repeat(${columns * 2}, minmax(0, 1fr))`,
    '& > *': { gridColumn: 'span 2' },
    ...(fullscreen &&
      fits &&
      inLastRow > 0 && {
        [`& > :nth-last-of-type(${inLastRow})`]: {
          gridColumn: `${columns - inLastRow + 1} / span 2`,
        },
      }),
  };
}
