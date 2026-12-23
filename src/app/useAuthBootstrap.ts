import { useEffect, useRef } from 'react';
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
import { linkStateAfterFailure } from '../services/googleOfflineRefresh';
import { ACTIVE_UID_STORAGE_KEY, clearAllPersonalLocalStorage, loadOfflineWorkspaceCache, OFFLINE_CAL_PREFIX, OFFLINE_GMAIL_PREFIX, WELCOME_MESSAGE } from '../utils/appHelpers/storage';
import { buildInitialHydrationHistory } from '../utils/appHelpers/hydration';
import { clearAuthHint, writeAuthHint } from '../services/authHint';
import { getAiAccount, releaseAiAccount, switchAiAccount } from '../ai/memory/accountScope';
import { startAccountMemorySync } from '../ai/memory/sync';
import { loadSavedMemories } from '../utils/appHelpers/storage';
import type { UseAuthAndWorkspaceInitParams } from './useAuthAndWorkspaceInit';

export function useAuthBootstrap(p: UseAuthAndWorkspaceInitParams): void {
  const live = useRef(p);
  live.current = p;
  useEffect(() => {
    const unsubFirebase = observeFirebaseUser((user) => {
      const uid = user && !user.isAnonymous ? user.uid : '';
      let previousUid = getAiAccount().uid;
      try { previousUid ||= localStorage.getItem(ACTIVE_UID_STORAGE_KEY) ?? ''; } catch { /* optional cache */ }
      const switching = Boolean(previousUid && previousUid !== uid);
      switchAiAccount(uid, (account) => {
        if (switching) clearAllPersonalLocalStorage();
        return startAccountMemorySync(account, previousUid === uid ? loadSavedMemories() : []);
      }, previousUid);
      if (switching) {
        if (!uid) clearAllPersonalLocalStorage();
        live.current.setMedications(DEFAULT_MEDICATIONS);
        live.current.setCreativeActivities(DEFAULT_CREATIVE_ACTIVITIES);
        live.current.setHabits(DEFAULT_HABITS);
        live.current.setMemories(DEFAULT_MEMORIES);
        live.current.setLifeProfile(DEFAULT_LIFE_PROFILE);
        live.current.setDeviceSettings(DEFAULT_DEVICE_SETTINGS);
        live.current.setChatMessages([WELCOME_MESSAGE]);
        live.current.setCalendarList([]);
        live.current.setCalendarEvents([]);
        live.current.setHydrationHistory(buildInitialHydrationHistory(10, live.current.activeTimeZone));
        live.current.setSilentNotifications([]);
        live.current.setGmailDigest([]);
        live.current.setGmailScannedCount(0);
        live.current.setGmailLastSyncedIso('');
      }
      live.current.setAccountUid(uid || null);
      if (!user || user.isAnonymous) {
        live.current.setFirebaseUser(null);
        live.current.hasHydratedRemoteRef.current = false;
        live.current.hasHydratedCloudChatRef.current = false;
        live.current.syncedChatTextByIdRef.current.clear();
        live.current.cloudChatIdsRef.current.clear();
        live.current.setFirestoreReady(false);
        live.current.setFirestoreSynced(false);
        return;
      }
      live.current.setFirebaseUser(user);
      try {
        localStorage.setItem(ACTIVE_UID_STORAGE_KEY, user.uid);
        if (previousUid !== user.uid) live.current.setChatMessages((prev) => [...prev]); // new sign-in: cache what is on screen
      } catch { /* ignore */ }
    });

    const unsubCalendar = initCalendarAuth(
      (user, token) => {
        writeAuthHint(user);
        live.current.setAuthUser(user);
        live.current.setNeedsAuth(false);
        live.current.setUseOfflineDemo(false);
        const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (offlineNow) live.current.setGoogleLinkState('offline');
        else if (token) live.current.onWorkspaceOnline();
        const cachedCal = loadOfflineWorkspaceCache<{ calendars?: GoogleCalendarInfo[]; events?: GoogleCalendarEventItem[]; syncedAtIso?: string }>(OFFLINE_CAL_PREFIX, user.uid);
        if (cachedCal) {
          if (Array.isArray(cachedCal.calendars) && cachedCal.calendars.length > 0) live.current.setCalendarList(cachedCal.calendars);
          if (Array.isArray(cachedCal.events)) live.current.setCalendarEvents(cachedCal.events);
        }
        const cachedGmail = loadOfflineWorkspaceCache<{ digestItems?: GmailDigestItem[]; scannedCount?: number; syncedIso?: string }>(OFFLINE_GMAIL_PREFIX, user.uid);
        if (cachedGmail) {
          if (Array.isArray(cachedGmail.digestItems)) live.current.setGmailDigest(cachedGmail.digestItems);
          if (typeof cachedGmail.scannedCount === 'number') live.current.setGmailScannedCount(cachedGmail.scannedCount);
          if (typeof cachedGmail.syncedIso === 'string') live.current.setGmailLastSyncedIso(cachedGmail.syncedIso);
        }
        const latestSyncIso = [cachedCal?.syncedAtIso, cachedGmail?.syncedIso]
          .filter((s): s is string => typeof s === 'string' && s.length > 0)
          .sort()
          .pop();
        if (latestSyncIso) live.current.setGoogleLastSyncedIso(latestSyncIso);
        if (token && !offlineNow) void live.current.refreshWorkspace(token, { forceGmail: true });
        if (token) {
          void live.current.hydrateGoogleDriveOnce(token);
        } else if (offlineNow) {
          live.current.hasHydratedGoogleDriveRef.current = true;
        } else {
          void getOrRefreshCalendarAccessToken().then((freshToken) => {
            if (freshToken) {
              live.current.onWorkspaceOnline();
              void live.current.refreshWorkspace(freshToken, { forceGmail: true });
              void live.current.hydrateGoogleDriveOnce(freshToken);
            } else {
              live.current.setGoogleLinkState(linkStateAfterFailure());
              live.current.hasHydratedGoogleDriveRef.current = true;
            }
          });
        }
      },
      () => {
        clearAuthHint();
        live.current.setAuthUser(null);
        live.current.setNeedsAuth(true);
        live.current.setGoogleLinkState('online');
        live.current.setGoogleLastSyncedIso('');
      }
    );

    return () => { unsubCalendar(); unsubFirebase(); releaseAiAccount(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
