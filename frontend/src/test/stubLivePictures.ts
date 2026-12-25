import { vi } from 'vitest';
import { FakeWebSocket } from './FakeWebSocket';

/** Fakes what live pictures need and jsdom lacks, and forgets old sockets. */
export function stubLivePictures(): void {
  FakeWebSocket.instances = [];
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
}
