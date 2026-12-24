import { useEffect } from 'react';

/**
 * Keeps the screen on while the calling component is shown, since phones do not
 * count a moving canvas as playing video. Browsers allow this only over HTTPS
 * or on localhost; elsewhere the screen turns off as usual.
 */
export function useWakeLock(): void {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const acquire = async () => {
      // The browser drops the lock whenever the page is hidden.
      if (document.hidden) return;
      try {
        const acquired = await navigator.wakeLock.request('screen');
        if (stopped) await acquired.release();
        else lock = acquired;
      } catch {
        // Refused, for example to save the battery.
      }
    };
    const onVisibilityChange = () => void acquire();
    void acquire();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void lock?.release();
    };
  }, []);
}
