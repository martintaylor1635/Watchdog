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
import { onAccessRefused } from './accessRefused';
import { NoAccessPage } from './NoAccessPage';
import { SignInPage } from './SignInPage';

const SessionContext = createContext<Session | null>(null);

/** Shows its children to people with a role, and others what they need. */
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
    return onAccessRefused(load);
  }, [load]);

  if (!session) return <LoadState error={error} onRetry={load} />;
  if (session.login_url && !session.user) {
    return <SignInPage loginUrl={session.login_url} />;
  }
  if (!session.role) return <NoAccessPage session={session} onRetry={load} />;
  return <SessionContext value={session}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = use(SessionContext);
  if (!session) throw new Error('useSession needs a SessionProvider.');
  return session;
}

/** Whether to offer what only administrators can do; the server checks too. */
export function useIsAdmin(): boolean {
  return useSession().role === 'admin';
}
