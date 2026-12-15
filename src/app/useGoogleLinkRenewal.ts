import { useEffect } from 'react';
import {
  getCalendarAccessToken,
  isCalendarTokenExpiringSoon,
  refreshGoogleCalendarTokenSilently,
} from '../services/googleCalendarAuth';
import { hasPermanentLink } from '../services/googleOfflineAccess';
import { getLastSilentRefreshOutcome } from '../services/googleOfflineRefresh';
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
      if (!hasPermanentLink(p.authUser!.uid)) {
        if (force) p.setGoogleLinkState(getCalendarAccessToken() ? 'online' : 'revoked');
        return;
      }
      if (!force && !isCalendarTokenExpiringSoon(5 * 60_000)) return;
      const token = await refreshGoogleCalendarTokenSilently();
      if (cancelled) return;
      if (token) {
        p.onWorkspaceOnline();
        p.setGmailNeedsReauth(false);
        if (force) void p.refreshWorkspace(token);
        if (!p.hasHydratedGoogleDriveRef.current) void p.hydrateGoogleDriveOnce(token);
      } else {
        p.setPermanentLinkActive(hasPermanentLink(p.authUser!.uid));
        const outcome = getLastSilentRefreshOutcome();
        p.setGoogleLinkState(outcome === 'offline' ? 'offline' : 'revoked');
      }
    };
    if (p.googleLinkState === 'revoked' && hasPermanentLink(p.authUser.uid) && navigator.onLine !== false) {
      void renewIfNeeded(true);
    }
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth < 768;
    const id = isMobile ? window.setInterval(() => void renewIfNeeded(false), 60_000) : undefined;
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
    if (!p.authUser || p.needsAuth || p.gmailNeedsReauth) return;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false && getCalendarAccessToken()) {
        void p.fetchGmailDigest(undefined, { silent: true });
      }
    }, 10 * 60_000);

    const handleOnlineReconnect = () => {
      p.gmailRetryAttemptRef.current = 0;
      p.clearGmailRetryTimers();
      if (!getCalendarAccessToken() && !hasPermanentLink(p.authUser?.uid)) return;
      void p.refreshWorkspace(undefined, { forceGmail: false });
    };

    const handleVisibilityResume = () => {
      if (
        document.visibilityState === 'visible' &&
        navigator.onLine !== false &&
        Date.now() - p.lastGmailAutoScanMsRef.current >= 10 * 60_000 &&
        getCalendarAccessToken()
      ) {
        void p.fetchGmailDigest(undefined, { silent: true });
      }
    };

    window.addEventListener('online', handleOnlineReconnect);
    document.addEventListener('visibilitychange', handleVisibilityResume);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('online', handleOnlineReconnect);
      document.removeEventListener('visibilitychange', handleVisibilityResume);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.authUser, p.needsAuth, p.gmailNeedsReauth, p.googleLinkState, p.fetchGmailDigest, p.refreshWorkspace, p.clearGmailRetryTimers]);
}
