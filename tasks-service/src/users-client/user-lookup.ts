/**
 * The outcome of asking the Users Service about one user.
 *
 * Reported verbatim on every enriched task response so a caller can tell the
 * three cases apart. `assignedUser: null` on its own cannot: a deleted user and
 * an unreachable Users Service look identical, and they mean opposite things -
 * one is permanent, the other says try again shortly.
 */
export enum AssignedUserStatus {
  /** Users answered and the user exists. */
  OK = 'OK',
  /** Users answered cleanly: no such user. A fact about the world. */
  NOT_FOUND = 'NOT_FOUND',
  /** Users could not be reached or did not answer usefully. We know nothing. */
  UNAVAILABLE = 'UNAVAILABLE',
}

/** The subset of a User that the Tasks Service ever shows. Never stored. */
export interface AssignedUser {
  name: string;
  email: string;
}

export type UserLookup =
  | { status: AssignedUserStatus.OK; user: AssignedUser }
  | { status: AssignedUserStatus.NOT_FOUND; user: null }
  | { status: AssignedUserStatus.UNAVAILABLE; user: null; reason: string };
