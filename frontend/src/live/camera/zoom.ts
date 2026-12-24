interface Size {
  width: number;
  height: number;
}

/** Pixels. As a place on the stage, measured from the middle of the stage. */
export interface Point {
  x: number;
  y: number;
}

/** The sizes that a zoom applies to. */
export interface ZoomLayout {
  stage: Size;
  /** The whole picture at scale 1, which lies in the middle of the stage. */
  picture: Size;
}

/**
 * `x` and `y` name the point of the picture that is in the middle of the
 * stage, as fractions of the picture, so a zoom survives a change of size.
 */
export interface Zoom {
  scale: number;
  x: number;
  y: number;
}

export const UNZOOMED: Zoom = { scale: 1, x: 0.5, y: 0.5 };
export const MAX_SCALE = 6;
export const DOUBLE_TAP_SCALE = 2.5;
/** Nobody can see a smaller zoom, but it would block scrolling and swipes. */
const MIN_ZOOMED_SCALE = 1.05;

/** Keeps the scale in range and the picture from being dragged out of view. */
export function limitZoom(zoom: Zoom, { stage, picture }: ZoomLayout): Zoom {
  if (zoom.scale < MIN_ZOOMED_SCALE) return UNZOOMED;
  const scale = Math.min(zoom.scale, MAX_SCALE);
  return {
    scale,
    x: limitCentre(zoom.x, stage.width / (picture.width * scale)),
    y: limitCentre(zoom.y, stage.height / (picture.height * scale)),
  };
}

/** `visible` is the part of the picture that the stage has room for. */
function limitCentre(centre: number, visible: number): number {
  if (visible >= 1) return 0.5;
  return Math.min(Math.max(centre, visible / 2), 1 - visible / 2);
}

/** Changes the scale while the picture stays put under `point`. */
export function zoomAt(
  zoom: Zoom,
  layout: ZoomLayout,
  point: Point,
  scale: number,
): Zoom {
  const next = Math.min(Math.max(scale, UNZOOMED.scale), MAX_SCALE);
  const change = 1 / zoom.scale - 1 / next;
  return limitZoom(
    {
      scale: next,
      x: zoom.x + (point.x / layout.picture.width) * change,
      y: zoom.y + (point.y / layout.picture.height) * change,
    },
    layout,
  );
}

export function panBy(zoom: Zoom, layout: ZoomLayout, distance: Point): Zoom {
  return limitZoom(
    {
      scale: zoom.scale,
      x: zoom.x - distance.x / (layout.picture.width * zoom.scale),
      y: zoom.y - distance.y / (layout.picture.height * zoom.scale),
    },
    layout,
  );
}

/** For an element with the size and place of the unzoomed picture. */
export function zoomTransform({ scale, x, y }: Zoom): string {
  const shift = (centre: number) => `${(0.5 - centre) * scale * 100}%`;
  return `translate(${shift(x)}, ${shift(y)}) scale(${scale})`;
}
