import {
  createContext,
  use,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { api, errorMessage } from '../api/client';
import type { Session } from '../api/types';
import { LoadState } from '../common/LoadState';
import { onSessionLost } from './sessionLost';
import { SignInPage } from './SignInPage';

const SessionContext = createContext<Session | null>(null);

/** Shows its children to people who may use Watchdog, others a login. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.getSession().then(
      (loaded) => {
        setSession(loaded);
        setError(null);
      },
      (failure: unknown) => {
        setError(errorMessage(failure));
      },
    );
  }, []);

  useEffect(() => {
    load();
    return onSessionLost(load);
  }, [load]);

  if (!session) return <LoadState error={error} onRetry={load} />;
  if (session.login_url && !session.user) {
    return <SignInPage loginUrl={session.login_url} />;
  }
  return <SessionContext value={session}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = use(SessionContext);
  if (!session) throw new Error('useSession needs a SessionProvider.');
  return session;
}
