import type { FrameHeader } from './types';

export interface Frame {
  header: FrameHeader;
  jpeg: Blob;
}

const LENGTH_BYTES = 4;
const decoder = new TextDecoder();

/**
 * Splits a `/ws/cameras/{id}` message: a 4-byte big-endian header length N,
 * N bytes of UTF-8 JSON, then the JPEG.
 */
export function parseFrame(message: ArrayBuffer): Frame {
  if (message.byteLength < LENGTH_BYTES) {
    throw new Error('Frame is shorter than its length prefix.');
  }
  const headerLength = new DataView(message).getUint32(0, false);
  const imageStart = LENGTH_BYTES + headerLength;
  if (imageStart > message.byteLength) {
    throw new Error('Frame is shorter than its header length.');
  }
  const headerBytes = new Uint8Array(message, LENGTH_BYTES, headerLength);
  return {
    header: JSON.parse(decoder.decode(headerBytes)) as FrameHeader,
    jpeg: new Blob([new Uint8Array(message, imageStart)], {
      type: 'image/jpeg',
    }),
  };
}
