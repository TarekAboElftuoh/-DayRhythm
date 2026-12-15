import { useEffect } from 'react';
import type {
  GmailDigestItem,
  GoogleCalendarEventItem,
  GoogleCalendarInfo,
} from '../types/dayrhythm';
import { DEFAULT_CREATIVE_ACTIVITIES, DEFAULT_DEVICE_SETTINGS, DEFAULT_HABITS, DEFAULT_MEDICATIONS, DEFAULT_MEMORIES } from '../firebase/typesAndDefaults';
import { DEFAULT_LIFE_PROFILE } from '../engines/lifeRhythmEngine';
import {
  getOrRefreshCalendarAccessToken,
  initCalendarAuth,
  observeFirebaseUser,
} from '../services/googleCalendarAuth';
import { hasPermanentLink } from '../services/googleOfflineAccess';
import { getLastSilentRefreshOutcome } from '../services/googleOfflineRefresh';
import { ACTIVE_UID_STORAGE_KEY, clearAllPersonalLocalStorage, loadOfflineWorkspaceCache, OFFLINE_CAL_PREFIX, OFFLINE_GMAIL_PREFIX, WELCOME_MESSAGE } from '../utils/appHelpers/storage';
import type { UseAuthAndWorkspaceInitParams } from './useAuthAndWorkspaceInit';

export function useAuthBootstrap(p: UseAuthAndWorkspaceInitParams): void {
  useEffect(() => {
    const unsubFirebase = observeFirebaseUser((user) => {
      p.setAccountUid(user && !user.isAnonymous ? user.uid : null);
      if (!user || user.isAnonymous) {
        p.setFirebaseUser(null);
        p.hasHydratedRemoteRef.current = false;
        p.hasHydratedCloudChatRef.current = false;
        p.syncedChatTextByIdRef.current.clear();
        p.cloudChatIdsRef.current.clear();
        p.setFirestoreReady(false);
        p.setFirestoreSynced(false);
        return;
      }
      p.setFirebaseUser(user);
      try {
        const prevUid = localStorage.getItem(ACTIVE_UID_STORAGE_KEY);
        if (prevUid && prevUid !== user.uid) {
          clearAllPersonalLocalStorage();
          p.setMedications(DEFAULT_MEDICATIONS);
          p.setCreativeActivities(DEFAULT_CREATIVE_ACTIVITIES);
          p.setHabits(DEFAULT_HABITS);
          p.setMemories(DEFAULT_MEMORIES);
          p.setLifeProfile(DEFAULT_LIFE_PROFILE);
          p.setDeviceSettings(DEFAULT_DEVICE_SETTINGS);
          p.setChatMessages([WELCOME_MESSAGE]);
          p.setGmailDigest([]);
          p.setGmailScannedCount(0);
          p.setGmailLastSyncedIso('');
        }
        localStorage.setItem(ACTIVE_UID_STORAGE_KEY, user.uid);
        if (prevUid !== user.uid) p.setChatMessages((prev) => [...prev]); // new sign-in: cache what is on screen
      } catch { /* ignore */ }
    });

    const unsubCalendar = initCalendarAuth(
      (user, token) => {
        p.setAuthUser(user);
        p.setNeedsAuth(false);
        p.setUseOfflineDemo(false);
        const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (offlineNow) p.setGoogleLinkState('offline');
        else if (token) p.onWorkspaceOnline();
        const cachedCal = loadOfflineWorkspaceCache<{ calendars?: GoogleCalendarInfo[]; events?: GoogleCalendarEventItem[]; syncedAtIso?: string }>(OFFLINE_CAL_PREFIX, user.uid);
        if (cachedCal) {
          if (Array.isArray(cachedCal.calendars) && cachedCal.calendars.length > 0) p.setCalendarList(cachedCal.calendars);
          if (Array.isArray(cachedCal.events)) p.setCalendarEvents(cachedCal.events);
        }
        const cachedGmail = loadOfflineWorkspaceCache<{ digestItems?: GmailDigestItem[]; scannedCount?: number; syncedIso?: string }>(OFFLINE_GMAIL_PREFIX, user.uid);
        if (cachedGmail) {
          if (Array.isArray(cachedGmail.digestItems)) p.setGmailDigest(cachedGmail.digestItems);
          if (typeof cachedGmail.scannedCount === 'number') p.setGmailScannedCount(cachedGmail.scannedCount);
          if (typeof cachedGmail.syncedIso === 'string') p.setGmailLastSyncedIso(cachedGmail.syncedIso);
        }
        const latestSyncIso = [cachedCal?.syncedAtIso, cachedGmail?.syncedIso]
          .filter((s): s is string => typeof s === 'string' && s.length > 0)
          .sort()
          .pop();
        if (latestSyncIso) p.setGoogleLastSyncedIso(latestSyncIso);
        if (token && !offlineNow) void p.refreshWorkspace(token, { forceGmail: true });
        if (token) {
          void p.hydrateGoogleDriveOnce(token);
        } else if (offlineNow) {
          p.hasHydratedGoogleDriveRef.current = true;
        } else {
          void getOrRefreshCalendarAccessToken().then((freshToken) => {
            if (freshToken) {
              p.onWorkspaceOnline();
              void p.refreshWorkspace(freshToken, { forceGmail: true });
              void p.hydrateGoogleDriveOnce(freshToken);
            } else {
              const outcome = hasPermanentLink(user.uid) ? getLastSilentRefreshOutcome() : 'revoked';
              p.setGoogleLinkState(navigator.onLine === false || outcome === 'offline' ? 'offline' : 'revoked');
              p.hasHydratedGoogleDriveRef.current = true;
            }
          });
        }
      },
      () => {
        p.setAuthUser(null);
        p.setNeedsAuth(true);
        p.setGoogleLinkState('online');
        p.setGoogleLastSyncedIso('');
      }
    );

    return () => { unsubCalendar(); unsubFirebase(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.refreshWorkspace]);
}
