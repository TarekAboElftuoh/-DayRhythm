import type { GoogleLinkState } from './googleOfflineAccess';

export function linkStateAfterFailure(): (prev: GoogleLinkState) => GoogleLinkState {
  return (prev) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
    return prev === 'revoked' ? prev : 'unlinked';
  };
}
