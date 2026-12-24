import type { Role, User } from '../api/types';

export const roleNames: Record<Role, string> = {
  viewer: 'Viewer',
  admin: 'Administrator',
};

/** The most recognisable of what is known about someone. */
export function userName({ name, email, user_id }: User): string {
  return name ?? email ?? user_id ?? '';
}
