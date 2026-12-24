import type { Detection } from '../api/types';
import { drawDetections, fitContain } from './overlay';

/**
 * Draws one picture and its detections, letterboxed into a canvas that
 * fills its container at device resolution. Owns the bitmap it shows.
 */
export class SceneRenderer {
  private bitmap: ImageBitmap | null = null;
  private detections: readonly Detection[] = [];
  private showOverlays = true;
  private readonly resizeObserver: ResizeObserver;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.resizeObserver = new ResizeObserver(() => {
      this.fitToElement();
    });
    this.resizeObserver.observe(canvas);
  }

  show(bitmap: ImageBitmap, detections: readonly Detection[]): void {
    this.bitmap?.close();
    this.bitmap = bitmap;
    this.detections = detections;
    this.draw();
  }

  setOverlays(show: boolean): void {
    this.showOverlays = show;
    this.draw();
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.bitmap?.close();
    this.bitmap = null;
  }

  private fitToElement(): void {
    const ratio = window.devicePixelRatio;
    this.canvas.width = Math.round(this.canvas.clientWidth * ratio);
    this.canvas.height = Math.round(this.canvas.clientHeight * ratio);
    this.draw();
  }

  private draw(): void {
    const context = this.canvas.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.bitmap) return;
    const image = fitContain(
      this.bitmap.width,
      this.bitmap.height,
      this.canvas.width,
      this.canvas.height,
    );
    context.drawImage(this.bitmap, image.x, image.y, image.width, image.height);
    if (this.showOverlays) {
      drawDetections(context, this.detections, image, window.devicePixelRatio);
    }
  }
}
