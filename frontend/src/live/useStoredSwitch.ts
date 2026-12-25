import { useState } from 'react';

/** An on or off choice that this browser remembers. */
export function useStoredSwitch(
  storageKey: string,
  initiallyOn: boolean,
): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(
    () => (localStorage.getItem(storageKey) ?? String(initiallyOn)) === 'true',
  );
  const change = (next: boolean) => {
    localStorage.setItem(storageKey, String(next));
    setOn(next);
  };
  return [on, change];
}
