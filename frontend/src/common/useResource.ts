import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../api/client';
import { useUpdates } from '../updates/UpdatesProvider';

interface Resource<T> {
  /** Undefined until the first load succeeds. */
  data: T | undefined;
  /** Message of the last failed load, cleared by a successful one. */
  error: string | null;
  reload: () => void;
}

/**
 * Loads data when `load` changes (keep it stable with useCallback), when
 * `reload` is called and after the update socket reconnects, since the data
 * may have changed while the connection was down. Answers to superseded
 * loads are ignored.
 */
export function useResource<T>(load: () => Promise<T>): Resource<T> {
  const { reconnects } = useUpdates();
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let current = true;
    load().then(
      (result) => {
        if (!current) return;
        setData(result);
        setError(null);
      },
      (failure: unknown) => {
        if (current) setError(errorMessage(failure));
      },
    );
    return () => {
      current = false;
    };
  }, [load, reloads, reconnects]);

  const reload = useCallback(() => {
    setReloads((count) => count + 1);
  }, []);
  return { data, error, reload };
}
