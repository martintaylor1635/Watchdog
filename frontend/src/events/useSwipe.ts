import { useRef, type TouchEvent } from 'react';

const MIN_DISTANCE_PX = 50;

/** Touch handlers that tell a sideways swipe from scrolling and zooming. */
export function useSwipe(onLeft: () => void, onRight: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: ({ touches }: TouchEvent) => {
      const touch = touches.item(0);
      const zoomedIn = (window.visualViewport?.scale ?? 1) > 1;
      start.current =
        touch && touches.length === 1 && !zoomedIn
          ? { x: touch.clientX, y: touch.clientY }
          : null;
    },
    onTouchEnd: ({ changedTouches }: TouchEvent) => {
      const touch = changedTouches.item(0);
      if (!start.current || !touch) return;
      const right = touch.clientX - start.current.x;
      const down = touch.clientY - start.current.y;
      start.current = null;
      if (Math.abs(right) < MIN_DISTANCE_PX) return;
      if (Math.abs(right) < 2 * Math.abs(down)) return;
      if (right < 0) onLeft();
      else onRight();
    },
    // The browser took over, for scrolling or its own back gesture.
    onTouchCancel: () => {
      start.current = null;
    },
  };
}
