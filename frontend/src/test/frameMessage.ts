import type { FrameHeader } from '../api/types';

/** A header for tests; only what a test cares about needs to be given. */
export function testHeader(changes: Partial<FrameHeader> = {}): FrameHeader {
  return {
    captured_at: '2026-12-24T17:00:00Z',
    width: 1280,
    height: 720,
    fps: 8,
    inference_ms: 40,
    detections: [],
    ...changes,
  };
}

/** What the server sends on `/ws/cameras/{id}` for one frame. */
export function frameMessage(
  header: FrameHeader,
  jpeg = new Uint8Array(),
): ArrayBuffer {
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  const message = new Uint8Array(4 + headerBytes.length + jpeg.length);
  new DataView(message.buffer).setUint32(0, headerBytes.length, false);
  message.set(headerBytes, 4);
  message.set(jpeg, 4 + headerBytes.length);
  return message.buffer;
}
