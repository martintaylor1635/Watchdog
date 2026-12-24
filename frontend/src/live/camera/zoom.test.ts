import { describe, expect, it } from 'vitest';
import {
  limitZoom,
  MAX_SCALE,
  panBy,
  UNZOOMED,
  zoomAt,
  type Point,
  type Zoom,
  type ZoomLayout,
} from './zoom';

const filled: ZoomLayout = {
  stage: { width: 400, height: 200 },
  picture: { width: 400, height: 200 },
};
/** A portrait picture with bars at its sides. */
const portrait: ZoomLayout = {
  stage: { width: 400, height: 200 },
  picture: { width: 100, height: 200 },
};

/** The fraction of the picture that is shown at a point of the stage. */
function pictureAt(zoom: Zoom, { picture }: ZoomLayout, point: Point): Point {
  return {
    x: zoom.x + point.x / (picture.width * zoom.scale),
    y: zoom.y + point.y / (picture.height * zoom.scale),
  };
}

describe('zoomAt', () => {
  it('keeps the point under the fingers in place', () => {
    const point = { x: 80, y: -30 };
    const zoomed = zoomAt(UNZOOMED, filled, point, 2);
    const further = zoomAt(zoomed, filled, point, 4);
    const before = pictureAt(UNZOOMED, filled, point);
    for (const zoom of [zoomed, further]) {
      const after = pictureAt(zoom, filled, point);
      expect(after.x).toBeCloseTo(before.x);
      expect(after.y).toBeCloseTo(before.y);
    }
  });

  it('does not go past the largest scale or drift there', () => {
    const point = { x: 80, y: 30 };
    const largest = zoomAt(UNZOOMED, filled, point, MAX_SCALE * 2);
    expect(largest.scale).toBe(MAX_SCALE);
    const again = zoomAt(largest, filled, point, MAX_SCALE * 2);
    expect(again.x).toBeCloseTo(largest.x);
    expect(again.y).toBeCloseTo(largest.y);
  });

  it('shows the whole picture again when zoomed out', () => {
    const zoomed = zoomAt(UNZOOMED, filled, { x: 150, y: 80 }, 3);
    expect(zoomAt(zoomed, filled, { x: -150, y: 0 }, 0.5)).toEqual(UNZOOMED);
    expect(zoomAt(zoomed, filled, { x: 0, y: 0 }, 1.02)).toEqual(UNZOOMED);
  });
});

describe('panBy', () => {
  const zoomedIn: Zoom = { scale: 2, x: 0.5, y: 0.5 };

  it('moves the picture with the finger', () => {
    const zoom = panBy(zoomedIn, filled, { x: 80, y: -40 });
    expect(zoom).toEqual({ scale: 2, x: 0.4, y: 0.6 });
  });

  it('stops at the edges of the picture', () => {
    const zoom = panBy(zoomedIn, filled, { x: 5000, y: -5000 });
    expect(zoom).toEqual({ scale: 2, x: 0.25, y: 0.75 });
  });

  it('keeps a picture narrower than the stage in the middle', () => {
    const zoom = panBy(zoomedIn, portrait, { x: 5000, y: 5000 });
    expect(zoom).toEqual({ scale: 2, x: 0.5, y: 0.25 });
  });
});

describe('limitZoom', () => {
  it('brings the picture back into view when the stage grows', () => {
    const corner = limitZoom({ scale: 2, x: 0, y: 0 }, filled);
    const wider = { ...filled, stage: { width: 700, height: 200 } };
    expect(limitZoom(corner, wider).x).toBeCloseTo(0.4375);
  });
});
