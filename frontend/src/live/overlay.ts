import type { Box, Detection } from '../api/types';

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

/** The same label always gets the same colour, across cameras and reloads. */
export function labelColor(label: string): string {
  let hash = 0;
  for (const char of label) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return `hsl(${hash % 360} 85% 60%)`;
}

export function confidenceText(confidence: number): string {
  return `${Math.round(confidence * 100)}%`;
}

const PLATE_BACKGROUND = '#ffd600';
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
  for (const detection of detections) {
    context.strokeStyle = labelColor(detection.label);
    strokeRect(context, boxToCanvas(detection.box, image));
    if (detection.plate_box) {
      context.strokeStyle = PLATE_BACKGROUND;
      strokeRect(context, boxToCanvas(detection.plate_box, image));
    }
  }
  // Text goes on top of every box, so no box line runs through a label.
  for (const detection of detections) {
    const color = labelColor(detection.label);
    const rect = boxToCanvas(detection.box, image);
    const tag = `${detection.label} ${confidenceText(detection.confidence)}`;
    context.font = `500 ${fontSize}px Roboto, sans-serif`;
    drawTag(context, tag, rect.x, rect.y, color, fontSize, image, 'above');
    if (detection.plate) {
      const plateSize = fontSize * 1.6;
      context.font = `700 ${plateSize}px "Roboto Mono", monospace`;
      drawTag(
        context,
        detection.plate,
        rect.x,
        rect.y + rect.height,
        PLATE_BACKGROUND,
        plateSize,
        image,
        'below',
      );
    }
  }
}

function strokeRect(context: CanvasRenderingContext2D, rect: Rect): void {
  context.strokeRect(rect.x, rect.y, rect.width, rect.height);
}

/** Text on a filled background, kept inside the picture. */
function drawTag(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  edgeY: number,
  background: string,
  fontSize: number,
  image: Rect,
  side: 'above' | 'below',
): void {
  const padding = fontSize * 0.25;
  const width = context.measureText(text).width + padding * 2;
  const height = fontSize + padding * 2;
  const wantedY = side === 'above' ? edgeY - height : edgeY;
  const left = clamp(x, image.x, image.x + image.width - width);
  const top = clamp(wantedY, image.y, image.y + image.height - height);
  context.fillStyle = background;
  context.fillRect(left, top, width, height);
  context.fillStyle = TAG_TEXT;
  context.fillText(text, left + padding, top + padding);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
