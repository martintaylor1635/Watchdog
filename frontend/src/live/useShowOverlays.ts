import { useState } from 'react';

const STORAGE_KEY = 'watchdog.showOverlays';

/** Remembered per browser, so a wall monitor keeps its choice after reload. */
export function useShowOverlays(): [boolean, (show: boolean) => void] {
  const [show, setShow] = useState(
    () => localStorage.getItem(STORAGE_KEY) !== 'false',
  );
  const change = (next: boolean) => {
    localStorage.setItem(STORAGE_KEY, String(next));
    setShow(next);
  };
  return [show, change];
}
