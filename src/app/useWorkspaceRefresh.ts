import { useCallback } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import { getOrRefreshCalendarAccessToken, refreshGoogleCalendarToken } from '../services/googleCalendarAuth';
import { hasPermanentLink, type GoogleLinkState } from '../services/googleOfflineAccess';
import { getLastSilentRefreshOutcome } from '../services/googleOfflineRefresh';

export interface UseWorkspaceRefreshParams {
  authUser: User | null;
  needsAuth: boolean;
  gmailNeedsReauthRef: React.MutableRefObject<boolean>;
  lastGmailAutoScanMsRef: React.MutableRefObject<number>;
  setGmailError: React.Dispatch<React.SetStateAction<string>>;
  setGmailNeedsReauth: React.Dispatch<React.SetStateAction<boolean>>;
  setAuthUser: React.Dispatch<React.SetStateAction<User | null>>;
  setNeedsAuth: React.Dispatch<React.SetStateAction<boolean>>;
  setGoogleLinkState: React.Dispatch<React.SetStateAction<GoogleLinkState>>;
  onWorkspaceOnline: (syncedAtIso?: string) => void;
  setIsRefreshingWorkspaceToken: React.Dispatch<React.SetStateAction<boolean>>;
  fetchCalendarEvents: (tokenOverride?: string) => Promise<void>;
  fetchGmailDigest: (tokenOverride?: string, options?: { silent?: boolean }) => Promise<void>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useWorkspaceRefresh({
  authUser, needsAuth, gmailNeedsReauthRef, lastGmailAutoScanMsRef, setGmailError, setGmailNeedsReauth,
  setAuthUser, setNeedsAuth, setGoogleLinkState, onWorkspaceOnline, setIsRefreshingWorkspaceToken,
  fetchCalendarEvents, fetchGmailDigest, showToast,
}: UseWorkspaceRefreshParams) {
  const refreshWorkspace = useCallback(
    async (tokenOverride?: string, options?: { forceGmail?: boolean }) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (authUser && !needsAuth) setGoogleLinkState('offline');
        return;
      }
      const effectiveToken = tokenOverride ?? (await getOrRefreshCalendarAccessToken());
      if (!effectiveToken) {
        if (authUser && !needsAuth) {
          const outcome = hasPermanentLink(authUser.uid) ? getLastSilentRefreshOutcome() : 'revoked';
          setGoogleLinkState(outcome === 'offline' ? 'offline' : 'revoked');
        }
        return;
      }
      const tasks: Promise<unknown>[] = [
        fetchCalendarEvents(effectiveToken),
      ];
      const shouldAutoScanGmail =
        Boolean(options?.forceGmail) ||
        (!gmailNeedsReauthRef.current && Date.now() - lastGmailAutoScanMsRef.current >= 5 * 60_000);
      if (shouldAutoScanGmail) {
        lastGmailAutoScanMsRef.current = Date.now();
        tasks.push(fetchGmailDigest(effectiveToken, { silent: !options?.forceGmail }));
      }
      await Promise.all(tasks);
    },
    [authUser, needsAuth, fetchCalendarEvents, fetchGmailDigest, gmailNeedsReauthRef, lastGmailAutoScanMsRef, setGoogleLinkState]
  );

  const handleRefreshWorkspaceToken = useCallback(async () => {
    setIsRefreshingWorkspaceToken(true);
    try {
      const res = await refreshGoogleCalendarToken();
      if (res) {
        setAuthUser(res.user);
        setNeedsAuth(false);
        onWorkspaceOnline();
        setGmailNeedsReauth(false);
        setGmailError('');
        await refreshWorkspace(res.accessToken, { forceGmail: true });
        showToast('🔄 تم تجديد ربط Google ومزامنة التقويم والمهام ✓', 'success');
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'تعذر تجديد رمز Google Workspace الآن.', 'error');
    } finally {
      setIsRefreshingWorkspaceToken(false);
    }
  }, [
    refreshWorkspace, setAuthUser, setGmailError, setGmailNeedsReauth,
    setIsRefreshingWorkspaceToken, setNeedsAuth, onWorkspaceOnline, showToast,
  ]);

  return { refreshWorkspace, handleRefreshWorkspaceToken };
}
