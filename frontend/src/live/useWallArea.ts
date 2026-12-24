import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Size } from './wallLayout';

/**
 * Measures the space in which the wall can show tiles without scrolling. Put
 * the returned ref on an empty element in the wall, styled with one of the
 * styles below.
 */
export function useWallArea(wallRef: RefObject<HTMLElement | null>) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<Size | null>(null);
  useLayoutEffect(() => {
    const element = areaRef.current;
    if (!element) return;
    const measure = () => {
      setArea({
        width: element.clientWidth,
        // The page style reserves the whole window, so take off what is above
        // the wall. In full screen that is nothing.
        height: element.clientHeight - (wallRef.current?.offsetTop ?? 0),
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [wallRef]);
  return { areaRef, area };
}

export const pageAreaStyle = {
  position: 'absolute',
  // Upwards from the wall, since below it would make the page scroll.
  inset: 'auto 0 100% 0',
  visibility: 'hidden',
  // The small viewport unit keeps tiles from resizing whenever a phone or
  // tablet hides its address bar.
  height: 'calc(100svh - var(--bottom-nav) - var(--page-gutter))',
} as const;

export const fullscreenAreaStyle = {
  position: 'fixed',
  top: 'env(safe-area-inset-top)',
  right: 'env(safe-area-inset-right)',
  bottom: 'env(safe-area-inset-bottom)',
  left: 'env(safe-area-inset-left)',
  visibility: 'hidden',
} as const;
