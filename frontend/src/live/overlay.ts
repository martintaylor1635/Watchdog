import type { Box, Detection } from '../api/types';
import {
  confidenceText,
  labelColor,
  PLATE_BACKGROUND,
} from '../common/detectionDisplay';
import { FONT_MONO, FONT_SANS } from '../theme';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Largest rectangle of the source's aspect ratio centred in the target. */
export function fitContain(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): Rect {
  const scale = Math.min(
    targetWidth / sourceWidth,
    targetHeight / sourceHeight,
  );
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return {
    x: (targetWidth - width) / 2,
    y: (targetHeight - height) / 2,
    width,
    height,
  };
}

/** Maps a box in frame fractions onto the area where the image is drawn. */
export function boxToCanvas(box: Box, image: Rect): Rect {
  return {
    x: image.x + box.x1 * image.width,
    y: image.y + box.y1 * image.height,
    width: (box.x2 - box.x1) * image.width,
    height: (box.y2 - box.y1) * image.height,
  };
}

const TAG_TEXT = '#000';

export function drawDetections(
  context: CanvasRenderingContext2D,
  detections: readonly Detection[],
  image: Rect,
  pixelRatio: number,
): void {
  // Text scales with the picture so tiles stay readable and the large view
  // is not cluttered, within limits that keep both legible.
  const fontSize = clamp(image.width / 45, 11 * pixelRatio, 18 * pixelRatio);
  context.lineWidth = Math.max(2, 2 * pixelRatio);
  context.textBaseline = 'top';
  for (const detection of detections) drawBoxes(context, detection, image);
  // Text goes on top of every box, so no box line runs through a label.
  for (const detection of detections) {
    drawTags(context, detection, image, fontSize);
  }
}

function drawBoxes(
  context: CanvasRenderingContext2D,
  detection: Detection,
  image: Rect,
): void {
  context.strokeStyle = labelColor(detection.label);
  strokeRect(context, boxToCanvas(detection.box, image));
  if (detection.plate_box) {
    context.strokeStyle = PLATE_BACKGROUND;
    strokeRect(context, boxToCanvas(detection.plate_box, image));
  }
}

function strokeRect(context: CanvasRenderingContext2D, rect: Rect): void {
  context.strokeRect(rect.x, rect.y, rect.width, rect.height);
}

/** The label above the detection's box and the plate, if read, below it. */
function drawTags(
  context: CanvasRenderingContext2D,
  detection: Detection,
  image: Rect,
  fontSize: number,
): void {
  const box = boxToCanvas(detection.box, image);
  drawTag(context, image, {
    text: `${detection.label} ${confidenceText(detection.confidence)}`,
    font: `500 ${fontSize}px ${FONT_SANS}`,
    fontSize,
    background: labelColor(detection.label),
    x: box.x,
    edgeY: box.y,
    side: 'above',
  });
  if (detection.plate) {
    const plateSize = fontSize * 1.6;
    drawTag(context, image, {
      text: detection.plate,
      font: `700 ${plateSize}px ${FONT_MONO}`,
      fontSize: plateSize,
      background: PLATE_BACKGROUND,
      x: box.x,
      edgeY: box.y + box.height,
      side: 'below',
    });
  }
}

interface Tag {
  text: string;
  font: string;
  fontSize: number;
  background: string;
  x: number;
  /** The edge of the box that the tag touches, on the given side of it. */
  edgeY: number;
  side: 'above' | 'below';
}

/** Text on a filled background, kept inside the picture. */
function drawTag(
  context: CanvasRenderingContext2D,
  image: Rect,
  tag: Tag,
): void {
  context.font = tag.font;
  const padding = tag.fontSize * 0.25;
  const width = context.measureText(tag.text).width + padding * 2;
  const height = tag.fontSize + padding * 2;
  const wantedY = tag.side === 'above' ? tag.edgeY - height : tag.edgeY;
  const left = clamp(tag.x, image.x, image.x + image.width - width);
  const top = clamp(wantedY, image.y, image.y + image.height - height);
  context.fillStyle = tag.background;
  context.fillRect(left, top, width, height);
  context.fillStyle = TAG_TEXT;
  context.fillText(tag.text, left + padding, top + padding);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
