import type { Box } from '../api/types';

/**
 * The CSS `object-position` that keeps a detection in view when a picture is
 * cropped to fill a frame (`object-fit: cover`). Ratios are width / height.
 */
export function cropPosition(
  detection: Box,
  pictureRatio: number,
  frameRatio: number,
): string {
  const visibleWidth = Math.min(1, frameRatio / pictureRatio);
  const visibleHeight = Math.min(1, pictureRatio / frameRatio);
  const left = (detection.x1 + detection.x2 - visibleWidth) / 2;
  const centredTop = (detection.y1 + detection.y2 - visibleHeight) / 2;
  // Of something too tall for the frame, the top says most: a face, not feet.
  const top = Math.min(centredTop, detection.y1);
  return `${offsetPercent(left, visibleWidth)}% ${offsetPercent(top, visibleHeight)}%`;
}

/** CSS counts 0% to 100% over the part of the picture that is cut off. */
function offsetPercent(start: number, visible: number): number {
  const cutOff = 1 - visible;
  if (cutOff === 0) return 50;
  return Math.round(Math.min(Math.max(start / cutOff, 0), 1) * 100);
}
