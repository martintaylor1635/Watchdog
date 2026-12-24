import Box from '@mui/material/Box';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { UNZOOMED, zoomTransform, type Zoom } from './zoom';

const ZOOMED_SHARPNESS = 2;
/** Few cameras deliver more, and drawing a larger canvas takes its toll. */
const MAX_CANVAS_WIDTH = 3840;

interface ZoomedPictureProps {
  zoom: Zoom;
  glides: boolean;
  aspectRatio: number;
  /** A canvas that fills its container. */
  children: ReactNode;
}

/** The largest picture that fits into the containing size container. */
export function ZoomedPicture({
  zoom,
  glides,
  aspectRatio,
  children,
}: ZoomedPictureProps) {
  const pictureRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1);
  useEffect(() => {
    const picture = pictureRef.current;
    if (!picture) return;
    const observer = new ResizeObserver(() => {
      setWidth(Math.max(picture.offsetWidth, 1));
    });
    observer.observe(picture);
    return () => {
      observer.disconnect();
    };
  }, []);
  const sharpness = zoom.scale > UNZOOMED.scale ? sharpnessFor(width) : 1;
  return (
    <Box
      ref={pictureRef}
      style={{
        width: `min(100cqw, ${100 * aspectRatio}cqh)`,
        aspectRatio,
        transform: zoomTransform(zoom),
      }}
      sx={{ transition: glides ? 'transform 200ms ease-out' : 'none' }}
    >
      {/* A canvas draws as many pixels as its layout size asks for, so lay it
          out larger and scale it back. */}
      <div
        style={{
          // Out of the flow, so that its size cannot stretch the picture.
          position: 'absolute',
          width: `${sharpness * 100}%`,
          height: `${sharpness * 100}%`,
          transform: `scale(${1 / sharpness})`,
          transformOrigin: '0 0',
        }}
      >
        {children}
      </div>
    </Box>
  );
}

/** How much denser to draw a zoomed picture, to show more of its detail. */
function sharpnessFor(width: number): number {
  const canvasWidth = width * window.devicePixelRatio;
  return Math.max(
    1,
    Math.min(ZOOMED_SHARPNESS, MAX_CANVAS_WIDTH / canvasWidth),
  );
}
