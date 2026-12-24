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
  /** Grows on discard, which makes a frame still decoding outdated. */
  private generation = 0;

  constructor(private readonly onFrame: FrameHandler) {}

  push(message: ArrayBuffer): void {
    this.waiting = message;
    if (!this.decoding) void this.decodeWaiting();
  }

  /** Never delivers what was pushed so far, not even a frame half decoded. */
  discard(): void {
    this.generation += 1;
    this.waiting = null;
  }

  private async decodeWaiting(): Promise<void> {
    this.decoding = true;
    while (this.waiting) {
      const message = this.waiting;
      const generation = this.generation;
      this.waiting = null;
      try {
        const frame = parseFrame(message);
        const bitmap = await createImageBitmap(frame.jpeg);
        if (generation === this.generation) this.onFrame(bitmap, frame.header);
        else bitmap.close();
      } catch {
        // A damaged frame is skipped; the next one replaces it shortly.
      }
    }
    this.decoding = false;
  }
}
