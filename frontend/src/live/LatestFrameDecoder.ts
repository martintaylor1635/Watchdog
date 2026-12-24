import { parseFrame } from '../api/frames';
import type { FrameHeader } from '../api/types';

type FrameHandler = (bitmap: ImageBitmap, header: FrameHeader) => void;

/**
 * Decodes camera messages one at a time. A message that arrives while
 * another is decoding waits; if a newer one arrives too, the waiting one is
 * dropped, so the picture never falls behind and never goes backwards.
 */
export class LatestFrameDecoder {
  private waiting: ArrayBuffer | null = null;
  private decoding = false;
  private onFrame: FrameHandler | null;

  constructor(onFrame: FrameHandler) {
    this.onFrame = onFrame;
  }

  push(message: ArrayBuffer): void {
    this.waiting = message;
    if (!this.decoding) void this.decodeWaiting();
  }

  /** Stops delivering frames; one still decoding is closed instead. */
  dispose(): void {
    this.onFrame = null;
    this.waiting = null;
  }

  private async decodeWaiting(): Promise<void> {
    this.decoding = true;
    while (this.waiting) {
      const message = this.waiting;
      this.waiting = null;
      try {
        const frame = parseFrame(message);
        const bitmap = await createImageBitmap(frame.jpeg);
        if (this.onFrame) this.onFrame(bitmap, frame.header);
        else bitmap.close();
      } catch {
        // A damaged frame is skipped; the next one replaces it shortly.
      }
    }
    this.decoding = false;
  }
}
