/**
 * Which account sessions may write to Drive. Open only after Drive was really read (backup merged in, or
 * confirmed missing): an unread backup may be the only good copy. `hasHydratedGoogleDriveRef` cannot answer
 * this, because an offline launch sets it without reading anything.
 */
const readable = new WeakSet<object>();

export const openDriveWrites = (session: object | null | undefined): void => { if (session) readable.add(session); };
export const closeDriveWrites = (session: object | null | undefined): void => { if (session) readable.delete(session); };
export const canWriteDrive = (session: object | null | undefined): boolean => Boolean(session && readable.has(session));
