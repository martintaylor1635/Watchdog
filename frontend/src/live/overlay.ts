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

/** Readable on any picture and next to any label colour. */
const TAG_BACKGROUND = 'rgba(12, 13, 15, 0.88)';
const TAG_TEXT = '#fff';
const PLATE_TEXT = '#000';
/** Around coloured lines, which would vanish in a picture of their colour. */
const HALO = 'rgba(0, 0, 0, 0.45)';

/** Pictures narrower than this, in CSS pixels, have no room for figures. */
const NARROW_PICTURE = 360;

/** Sizes in canvas pixels, chosen for the size the picture is shown at. */
interface Style {
  fontSize: number;
  lineWidth: number;
  haloWidth: number;
  cornerRadius: number;
  showConfidence: boolean;
}

function styleFor(image: Rect, pixelRatio: number): Style {
  const shownWidth = image.width / pixelRatio;
  return {
    // Grows more slowly than the picture: small tiles stay readable and the
    // large view is not cluttered.
    fontSize: clamp(8 + shownWidth / 160, 11, 20) * pixelRatio,
    lineWidth: clamp(shownWidth / 500, 1.5, 3) * pixelRatio,
    haloWidth: pixelRatio,
    cornerRadius: clamp(shownWidth / 200, 2, 5) * pixelRatio,
    showConfidence: shownWidth >= NARROW_PICTURE,
  };
}

export function drawDetections(
  context: CanvasRenderingContext2D,
  detections: readonly Detection[],
  image: Rect,
  pixelRatio: number,
): void {
  const style = styleFor(image, pixelRatio);
  for (const detection of detections) {
    drawBoxes(context, detection, image, style);
  }
  // Text goes on top of every box, so no box line runs through a label.
  for (const detection of detections) {
    drawTags(context, detection, image, style);
  }
}

function drawBoxes(
  context: CanvasRenderingContext2D,
  detection: Detection,
  image: Rect,
  style: Style,
): void {
  const box = boxToCanvas(detection.box, image);
  strokeBox(context, box, labelColor(detection.label), style);
  if (detection.plate_box) {
    const plateBox = boxToCanvas(detection.plate_box, image);
    strokeBox(context, plateBox, PLATE_BACKGROUND, style);
  }
}

function strokeBox(
  context: CanvasRenderingContext2D,
  box: Rect,
  color: string,
  style: Style,
): void {
  // Drawn inside the box, so that lines at the edge of the picture show whole.
  const inset = style.lineWidth / 2;
  context.beginPath();
  context.roundRect(
    box.x + inset,
    box.y + inset,
    Math.max(0, box.width - style.lineWidth),
    Math.max(0, box.height - style.lineWidth),
    style.cornerRadius,
  );
  context.strokeStyle = HALO;
  context.lineWidth = style.lineWidth + style.haloWidth * 2;
  context.stroke();
  context.strokeStyle = color;
  context.lineWidth = style.lineWidth;
  context.stroke();
}

/** The label above the detection's box and, if read, the plate below its own. */
function drawTags(
  context: CanvasRenderingContext2D,
  detection: Detection,
  image: Rect,
  style: Style,
): void {
  const box = boxToCanvas(detection.box, image);
  drawTag(context, image, {
    text: style.showConfidence
      ? `${detection.label} ${confidenceText(detection.confidence)}`
      : detection.label,
    font: `500 ${style.fontSize}px ${FONT_SANS}`,
    fontSize: style.fontSize,
    color: TAG_TEXT,
    background: TAG_BACKGROUND,
    swatch: labelColor(detection.label),
    x: box.x,
    edgeY: box.y,
    side: 'above',
  });
  if (detection.plate) {
    const plateSize = style.fontSize * 1.3;
    const plateBox = detection.plate_box
      ? boxToCanvas(detection.plate_box, image)
      : box;
    drawTag(context, image, {
      text: detection.plate,
      font: `700 ${plateSize}px ${FONT_MONO}`,
      fontSize: plateSize,
      color: PLATE_TEXT,
      background: PLATE_BACKGROUND,
      swatch: null,
      x: plateBox.x,
      edgeY: plateBox.y + plateBox.height,
      side: 'below',
    });
  }
}

interface Tag {
  text: string;
  font: string;
  fontSize: number;
  color: string;
  background: string;
  /** Colour of a bar before the text that ties the tag to its box. */
  swatch: string | null;
  x: number;
  /** The edge of the box next to the tag, on the given side of it. */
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
  context.textBaseline = 'middle';
  const padding = tag.fontSize * 0.45;
  const swatchWidth = tag.swatch ? tag.fontSize * 0.25 : 0;
  const width = swatchWidth + context.measureText(tag.text).width + padding * 2;
  const height = tag.fontSize * 1.55;
  const gap = tag.fontSize * 0.2;
  const wantedY =
    tag.side === 'above' ? tag.edgeY - height - gap : tag.edgeY + gap;
  const left = clamp(tag.x, image.x, image.x + image.width - width);
  const top = clamp(wantedY, image.y, image.y + image.height - height);

  context.save();
  context.beginPath();
  context.roundRect(left, top, width, height, tag.fontSize * 0.25);
  context.clip();
  context.fillStyle = tag.background;
  context.fillRect(left, top, width, height);
  if (tag.swatch) {
    context.fillStyle = tag.swatch;
    context.fillRect(left, top, swatchWidth, height);
  }
  context.restore();

  context.fillStyle = tag.color;
  // The middle of the em box is slightly above the middle of the letters.
  const baselineShift = tag.fontSize * 0.06;
  context.fillText(
    tag.text,
    left + swatchWidth + padding,
    top + height / 2 + baselineShift,
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
