import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  const viewport = window.visualViewport;
  viewport?.addEventListener('resize', onChange);
  viewport?.addEventListener('scroll', onChange);
  return () => {
    viewport?.removeEventListener('resize', onChange);
    viewport?.removeEventListener('scroll', onChange);
  };
}

/**
 * The part of the window that the on-screen keyboard leaves free. Phones lay
 * the keyboard over the page, so CSS alone cannot keep anything above it.
 */
export function useVisibleArea() {
  const height = useSyncExternalStore(subscribe, () =>
    Math.round(window.visualViewport?.height ?? window.innerHeight),
  );
  const top = useSyncExternalStore(subscribe, () =>
    Math.round(window.visualViewport?.offsetTop ?? 0),
  );
  return { height, top };
}
