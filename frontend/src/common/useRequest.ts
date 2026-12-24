import { useState } from 'react';
import { errorMessage, fieldMessages } from '../api/client';

/** Sends a request when asked to, unlike `useResource`, which loads at once. */
export function useRequest<T>() {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (send: () => Promise<T>) => {
    setBusy(true);
    setError(null);
    try {
      setData(await send());
    } catch (failure) {
      setData(undefined);
      setError(fieldMessages(failure) || errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };
  return { data, error, busy, run };
}
