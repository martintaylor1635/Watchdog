import { act, renderHook } from '@testing-library/react';
import { useFadingControls } from './useFadingControls';

describe('useFadingControls', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function renderControls(initiallyFades: boolean) {
    return renderHook(({ fades }) => useFadingControls(fades, 'gate'), {
      initialProps: { fades: initiallyFades },
    });
  }

  function passTime(ms: number) {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  }

  it('fades a while after the last use', () => {
    const { result } = renderControls(true);
    passTime(3000);
    act(() => {
      result.current.reveal();
    });
    passTime(3000);
    expect(result.current.visible).toBe(true);

    passTime(1000);

    expect(result.current.visible).toBe(false);
  });

  it('starts out shown even if the picture was tapped before', () => {
    const { result, rerender } = renderControls(false);
    act(() => {
      result.current.hide();
    });

    rerender({ fades: true });

    expect(result.current.visible).toBe(true);
  });
});
