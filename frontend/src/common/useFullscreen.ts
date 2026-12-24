import { useCallback, useEffect, useState, type RefObject } from 'react';

/**
 * Whether an element should fill the screen. The caller styles it with
 * `fullscreenStyle` while `active`, because iPhones refuse real full screen for
 * anything but <video>; there it covers the page instead of the whole screen.
 * Escape and the browser's own way out both end it.
 */
export function useFullscreen(elementRef: RefObject<HTMLElement | null>) {
  const [active, setActive] = useState(false);

  const enter = useCallback(() => {
    setActive(true);
    const element = elementRef.current;
    // Absent on iPhones, whatever the DOM types say.
    if (element && document.fullscreenEnabled) {
      element.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
        // Refused by the browser; covering the page has to do.
      });
    }
  }, [elementRef]);

  const exit = useCallback(() => {
    setActive(false);
    if (document.fullscreenElement) void document.exitFullscreen();
  }, []);

  useEffect(() => {
    if (!active) return;
    const onChange = () => {
      if (!document.fullscreenElement) setActive(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') exit();
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('keydown', onKeyDown);
    // The page behind must not scroll under the covering element.
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = overflow;
    };
  }, [active, exit]);

  return { active, enter, exit };
}

export const fullscreenStyle = {
  position: 'fixed',
  inset: 0,
  zIndex: 'modal',
  bgcolor: 'common.black',
} as const;
