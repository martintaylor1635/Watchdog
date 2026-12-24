const listeners = new Set<() => void>();

/**
 * Calls the listener when the server refuses a request because the login ended
 * or the user may no longer do it.
 */
export function onAccessRefused(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function reportAccessRefused(): void {
  for (const listener of listeners) listener();
}
