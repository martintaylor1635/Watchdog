import { vi } from 'vitest';

/** Fakes what live pictures need and jsdom lacks. */
export function stubLivePictures(): void {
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
