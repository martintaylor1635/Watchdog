import type { Role, User } from '../api/types';

export const roleNames: Record<Role, string> = {
  viewer: 'Viewer',
  admin: 'Administrator',
};

/** The most recognisable of what is known about someone. */
export function userName({ name, email, user_id }: User): string {
  return name ?? email ?? user_id ?? '';
}

/** Says who has the access, as an address can pass to somebody else. */
export function tiedTo(userId: string): string {
  return `Tied to user ID ${userId}`;
}

/** What the login provider vouches for, unlike the name. */
export function userAddress({ email, user_id }: User): string {
  return email ?? user_id ?? '';
}

/**
 * Tells people apart where a mix-up would give or take the wrong access. The
 * login provider may let them choose their name, so it comes second, where it
 * can neither replace the address nor push it out of a title that is cut off.
 */
export function userIdentity(user: User): string {
  const address = userAddress(user);
  const name = userName(user);
  return name === address ? address : `${address} (${name})`;
}
