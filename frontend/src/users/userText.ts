import type { Role, User } from '../api/types';

export const roleNames: Record<Role, string> = {
  viewer: 'Viewer',
  admin: 'Administrator',
};

/** The most recognisable of what is known about someone. */
export function userName({ name, email, user_id }: User): string {
  return name ?? email ?? user_id ?? '';
}

/**
 * Says who has the access of an address, as it can pass to somebody else. Null
 * for people added by ID, and until someone signs in with the address.
 */
export function tiedTo({ email, user_id }: User): string | null {
  return email && user_id ? `Tied to user ID ${user_id}` : null;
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
