import { parseFrame } from './frames';
import type { FrameHeader } from './types';

function message(header: FrameHeader, jpeg: Uint8Array): ArrayBuffer {
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  const buffer = new ArrayBuffer(4 + headerBytes.length + jpeg.length);
  new DataView(buffer).setUint32(0, headerBytes.length, false);
  new Uint8Array(buffer).set(headerBytes, 4);
  new Uint8Array(buffer).set(jpeg, 4 + headerBytes.length);
  return buffer;
}

const header: FrameHeader = {
  captured_at: '2026-12-24T17:00:00Z',
  width: 1920,
  height: 1080,
  fps: 12.5,
  inference_ms: 31,
  detections: [
    {
      // Multi-byte characters make the byte length differ from the string
      // length, which a parser counting characters would get wrong.
      label: 'Straßenbahn 🚋 電車',
      confidence: 0.9,
      box: { x1: 0.1, y1: 0.2, x2: 0.3, y2: 0.4 },
      model: 'yolo26n.pt',
      track_id: 7,
      plate: null,
      plate_box: null,
    },
  ],
};

describe('parseFrame', () => {
  it('splits the header from the JPEG when the header has multi-byte text', async () => {
    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9,
    ]);

    const frame = parseFrame(message(header, jpeg));

    expect(frame.header).toEqual(header);
    expect(frame.jpeg.type).toBe('image/jpeg');
    expect(new Uint8Array(await frame.jpeg.arrayBuffer())).toEqual(jpeg);
  });

  it('rejects a message shorter than its header length', () => {
    const truncated = message(header, new Uint8Array()).slice(0, 20);

    expect(() => parseFrame(truncated)).toThrow();
  });
});
