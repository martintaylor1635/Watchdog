import { useEffect, useState, type RefObject } from 'react';

/** Far enough ahead that a picture is usually there when it scrolls in. */
const LOOK_AHEAD = '25%';

/** Whether an element is in the window, or about to scroll into it. */
export function useOnScreen(elementRef: RefObject<Element | null>): boolean {
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        // Entries are in time order, so the last one is current.
        setOnScreen(entries.at(-1)?.isIntersecting ?? false);
      },
      // The full-screen wall scrolls in its own box, not with the window.
      { rootMargin: LOOK_AHEAD, scrollMargin: LOOK_AHEAD },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [elementRef]);
  return onScreen;
}
