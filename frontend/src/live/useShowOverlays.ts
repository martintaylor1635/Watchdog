import { useStoredSwitch } from './useStoredSwitch';

/** Remembered per browser, so a wall monitor keeps its choice after reload. */
export function useShowOverlays() {
  return useStoredSwitch('watchdog.showOverlays', true);
}
