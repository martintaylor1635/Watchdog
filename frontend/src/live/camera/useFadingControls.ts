import { useCallback, useEffect, useState } from 'react';

const SHOWN_MS = 3500;

/**
 * Whether controls over a picture are shown. While `fades` is set they go
 * away a few seconds after they were last revealed or the camera changed.
 */
export function useFadingControls(fades: boolean, cameraId: string) {
  const [faded, setFaded] = useState(false);
  const [reveals, setReveals] = useState(0);

  useEffect(() => {
    if (!fades) return;
    const timer = window.setTimeout(() => {
      setFaded(true);
    }, SHOWN_MS);
    return () => {
      window.clearTimeout(timer);
      setFaded(false);
    };
  }, [fades, cameraId, reveals]);

  const reveal = useCallback(() => {
    setReveals((count) => count + 1);
  }, []);
  const hide = useCallback(() => {
    // Remembered otherwise, which would hide them as soon as they may fade.
    if (fades) setFaded(true);
  }, [fades]);
  return { visible: !fades || !faded, reveal, hide };
}
