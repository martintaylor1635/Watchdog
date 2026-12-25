import type { Role, SignedIn } from '../api/types';

/** What `/api/session` answers to someone who signed in. */
export function testSession(role: Role | null): SignedIn {
  return {
    user: { id: '1', name: 'Ada' },
    role,
    login_url: 'https://watchdog.example/auth/login',
    logout_url: '/auth/logout',
  };
}
