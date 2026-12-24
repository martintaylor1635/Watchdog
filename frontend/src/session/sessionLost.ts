const listeners = new Set<() => void>();

/** Calls the listener when the server refuses a request without a login. */
export function onSessionLost(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function reportSessionLost(): void {
  for (const listener of listeners) listener();
}
