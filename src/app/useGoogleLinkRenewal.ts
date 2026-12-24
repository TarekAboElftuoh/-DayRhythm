import { useEffect } from 'react';
import {
  getCalendarAccessToken,
  isCalendarTokenExpiringSoon,
  refreshGoogleCalendarTokenSilently,
} from '../services/googleCalendarAuth';
import { hasPermanentLink } from '../services/googleOfflineAccess';
import { canRenewSilently } from '../services/nativeGoogleToken';
import { linkStateAfterFailure } from '../services/googleOfflineRefresh';
import type { UseAuthAndWorkspaceInitParams } from './useAuthAndWorkspaceInit';

export function useGoogleLinkRenewal(p: UseAuthAndWorkspaceInitParams): void {
  useEffect(() => {
    const w = window as Window & { __dayRhythmPermanentLinkResult?: { ok: boolean; error?: string } };
    const result = w.__dayRhythmPermanentLinkResult;
    if (!result) return;
    delete w.__dayRhythmPermanentLinkResult;
    if (result.ok) {
      p.setPermanentLinkActive(true);
      p.onWorkspaceOnline();
      p.showToast('🔗 تم الربط الدائم مع Google على هذا الجهاز ✓', 'success');
      void p.hydrateGoogleDriveOnce();
    } else if (result.error) {
      p.showToast(result.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.showToast, p.hydrateGoogleDriveOnce]);

  useEffect(() => {
    if (!p.authUser || p.needsAuth) return;
    let cancelled = false;
    const renewIfNeeded = async (force: boolean) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        p.setGoogleLinkState('offline');
        return;
      }
      if (!canRenewSilently(p.authUser!.uid)) {
        if (force || !getCalendarAccessToken()) {
          p.setGoogleLinkState((prev) => (getCalendarAccessToken() ? 'online' : prev === 'revoked' ? prev : 'unlinked'));
        }
        return;
      }
      if (!force && !isCalendarTokenExpiringSoon(5 * 60_000)) return;
      const hadToken = Boolean(getCalendarAccessToken());
      const token = await refreshGoogleCalendarTokenSilently();
      if (cancelled) return;
      if (token) {
        p.onWorkspaceOnline();
        p.setGmailNeedsReauth(false);
        if (force || !hadToken) void p.refreshWorkspace(token);
        if (!p.hasHydratedGoogleDriveRef.current) void p.hydrateGoogleDriveOnce(token);
      } else {
        p.setPermanentLinkActive(hasPermanentLink(p.authUser!.uid));
        p.setGoogleLinkState(linkStateAfterFailure());
      }
    };
    if (p.googleLinkState === 'revoked' && canRenewSilently(p.authUser.uid) && navigator.onLine !== false) {
      void renewIfNeeded(true);
    }
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth < 768;
    const id = isMobile && canRenewSilently(p.authUser.uid) ? window.setInterval(() => void renewIfNeeded(false), 60_000) : undefined;
    const onVisible = () => { if (document.visibilityState === 'visible') void renewIfNeeded(false); };
    const onOffline = () => p.setGoogleLinkState('offline');
    const onOnline = () => {
      if (getCalendarAccessToken()) p.onWorkspaceOnline();
      else void renewIfNeeded(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.authUser, p.needsAuth, p.googleLinkState, p.refreshWorkspace]);

  useEffect(() => {
    if (!p.authUser || p.needsAuth) return;
    const handleOnlineReconnect = () => {
      p.gmailRetryAttemptRef.current = 0;
      p.clearGmailRetryTimers();
      if (!getCalendarAccessToken() && !canRenewSilently(p.authUser?.uid)) return;
      void p.refreshWorkspace(undefined, { forceGmail: false });
    };
    window.addEventListener('online', handleOnlineReconnect);
    return () => {
      window.removeEventListener('online', handleOnlineReconnect);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.authUser, p.needsAuth, p.googleLinkState, p.refreshWorkspace, p.clearGmailRetryTimers]);
}
