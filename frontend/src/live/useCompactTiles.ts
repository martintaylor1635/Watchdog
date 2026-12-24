import { useState } from 'react';

const STORAGE_KEY = 'watchdog.compactTiles';

/** Whether phones show two cameras per row; remembered per browser. */
export function useCompactTiles(): [boolean, (compact: boolean) => void] {
  const [compact, setCompact] = useState(
    () => localStorage.getItem(STORAGE_KEY) === 'true',
  );
  const change = (next: boolean) => {
    localStorage.setItem(STORAGE_KEY, String(next));
    setCompact(next);
  };
  return [compact, change];
}
