/** A local edit of an account-synced value; `useAccountChangePush` writes it to the cloud. */
export const ACCOUNT_CHANGE_EVENT = 'dayrhythm:account-change';

export function emitAccountChange(patch: Record<string, unknown>): void {
  window.dispatchEvent(new CustomEvent(ACCOUNT_CHANGE_EVENT, { detail: patch }));
}
