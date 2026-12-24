import { act, render } from '@testing-library/react';
import type { FrameHeader } from '../api/types';
import { FakeWebSocket } from '../test/FakeWebSocket';
import { useFrameStream, type StreamView } from './useFrameStream';

const header: FrameHeader = {
  captured_at: '2026-01-01T00:00:00Z',
  width: 1280,
  height: 720,
  fps: 8,
  inference_ms: 40,
  detections: [],
};

function frameMessage(): ArrayBuffer {
  const json = new TextEncoder().encode(JSON.stringify(header));
  const message = new Uint8Array(4 + json.length);
  new DataView(message.buffer).setUint32(0, json.length);
  message.set(json, 4);
  return message.buffer;
}

function pushFrame() {
  FakeWebSocket.instances.at(-1)?.onmessage?.({ data: frameMessage() });
}

async function receiveFrame() {
  pushFrame();
  // Decoding finishes in microtasks; the view follows on its timer.
  await act(() => vi.advanceTimersByTimeAsync(600));
}

function setPageHidden(hidden: boolean) {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

function renderStream() {
  const shown: { view: StreamView | null } = { view: null };
  function Stream({ paused }: { paused: boolean }) {
    const { canvasRef, view } = useFrameStream('gate', true, paused);
    shown.view = view;
    return <canvas ref={canvasRef} />;
  }
  const { rerender } = render(<Stream paused={false} />);
  return {
    shown,
    setPaused: (paused: boolean) => {
      rerender(<Stream paused={paused} />);
    },
  };
}

const waitingForPicture = {
  hasPicture: false,
  stalledSeconds: null,
  aspectRatio: 16 / 9,
};

describe('useFrameStream', () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.stubGlobal(
      'ResizeObserver',
      vi.fn(function () {
        return { observe: vi.fn(), disconnect: vi.fn() };
      }),
    );
    vi.stubGlobal('createImageBitmap', () =>
      Promise.resolve({ width: 1280, height: 720, close: vi.fn() }),
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports a stall when frames stop while it is streaming', async () => {
    const { shown } = renderStream();
    await receiveFrame();
    expect(shown.view).toMatchObject({
      hasPicture: true,
      stalledSeconds: null,
    });

    await act(() => vi.advanceTimersByTimeAsync(10_000));

    expect(shown.view?.stalledSeconds).toBeGreaterThanOrEqual(9);
  });

  it('waits for a new picture after a pause, not showing the old one', async () => {
    const { shown, setPaused } = renderStream();
    await receiveFrame();

    setPaused(true);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(FakeWebSocket.instances).toHaveLength(1);
    setPaused(false);

    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(shown.view).toMatchObject(waitingForPicture);
    await receiveFrame();
    expect(shown.view?.hasPicture).toBe(true);
  });

  it('treats a hidden page like a pause', async () => {
    const { shown } = renderStream();
    await receiveFrame();

    // This frame is still being decoded when the page is hidden.
    pushFrame();
    setPageHidden(true);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    setPageHidden(false);

    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(shown.view).toMatchObject(waitingForPicture);
  });
});
