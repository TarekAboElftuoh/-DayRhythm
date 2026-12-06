import { useEffect } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import { getNativeCloudAuthPayload } from '../firebase/core';
import { getAndroidBridge } from '../services/nativeBridgeTypes';
import type { SyncedRhythmPayload } from '../firebase/typesAndDefaults';
import { deleteCloudCompleted, fetchCloudUserSettings } from '../services/cloudState/hydrationAndSettings';
import { deleteTasksVaultListIfPresent } from '../services/cloudState/userDocAndVault';
import type { UserSettingsPayload } from '../services/cloudState/types';
import { getOrRefreshCalendarAccessToken } from '../services/googleCalendarAuth';
import { serializeRhythmFields } from '../utils/appHelpers/misc';
import { sanitizeRhythmPayload } from './sanitizers';
import { accountSeedPatch } from './accountSeed';
import { filterQueuedPatches, getDeviceLocationFix, overlayDeviceLocation } from './hydrationMerge';
import { setSpircHydrated } from '../services/spirc/entityBus';
import type { LifeProfile } from '../types/dayrhythm';

export interface UseInitialCloudSettingsLoaderParams {
  firebaseUser: User | null;
  setIsLoadingSettings: React.Dispatch<React.SetStateAction<boolean>>;
  isLoadingSettingsRef: React.MutableRefObject<boolean>;
  hasHydratedRemoteRef: React.MutableRefObject<boolean>;
  lastFirestoreUpdatedAtRef: React.MutableRefObject<number>;
  setFirestoreReady: React.Dispatch<React.SetStateAction<boolean>>;
  setFirestoreSynced: React.Dispatch<React.SetStateAction<boolean>>;
  applyOrDefer: (remote: SyncedRhythmPayload) => void;
  lastServerFieldsRef: React.MutableRefObject<Record<string, string>>;
  pendingPatchesBeforeHydrationRef: React.MutableRefObject<Array<Partial<UserSettingsPayload>>>;
  saveCloudUserSettingsImmediately: (patch?: Partial<UserSettingsPayload>) => Promise<void>;
  localWriteLockUntilRef: React.MutableRefObject<number>;
  lifeProfileRef: React.MutableRefObject<LifeProfile>;
  setLifeProfile: React.Dispatch<React.SetStateAction<LifeProfile>>;
}

export function useInitialCloudSettingsLoader(p: UseInitialCloudSettingsLoaderParams): void {
  useEffect(() => {
    const uid = p.firebaseUser?.uid;
    // Sign-out and account switch wipe the stored watermark; the in-memory copy must follow it.
    // (Literal LAST_FIRESTORE_UPDATED_AT_KEY, as in the wipe list.)
    if (uid && !localStorage.getItem('dayrhythm_firestore_updated_at_v1')) p.lastFirestoreUpdatedAtRef.current = 0;
    if (!uid || p.firebaseUser?.isAnonymous) {
      p.setIsLoadingSettings(false);
      p.isLoadingSettingsRef.current = false;
      p.hasHydratedRemoteRef.current = true;
      setSpircHydrated(true);
      return;
    }

    let isMounted = true;
    let inFlight = false;
    let loaded = false;
    let failures = 0;
    let retryTimer: number | undefined;
    p.hasHydratedRemoteRef.current = false;
    setSpircHydrated(false);
    p.setIsLoadingSettings(true);
    p.isLoadingSettingsRef.current = true;

    async function loadCloudSettings() {
      if (!isMounted || inFlight || loaded) return;
      inFlight = true;
      window.clearTimeout(retryTimer);
      try {
        let cloudData: UserSettingsPayload | null;
        try {
          cloudData = await fetchCloudUserSettings(uid!);
        } catch (err) {
          // Unknown cloud state: stay unhydrated (no seeding, patches stay queued) and try again.
          console.warn('[CloudSync] Cloud read failed, will retry:', err);
          if (isMounted) retryTimer = window.setTimeout(() => void loadCloudSettings(), Math.min(60_000, 2_000 * 2 ** failures++));
          return;
        }
        if (!isMounted) return;
        loaded = true;

        // A boot-time local write (GPS, timezone) must not make the first account apply skip fields.
        p.localWriteLockUntilRef.current = 0;
        if (cloudData) {
          p.applyOrDefer(cloudData as unknown as SyncedRhythmPayload);
          try {
            p.lastServerFieldsRef.current = serializeRhythmFields(sanitizeRhythmPayload(cloudData as SyncedRhythmPayload));
          } catch { /* ignore */ }
        }
        // Account profile first, then only this device's fresh location fields on top.
        const located = overlayDeviceLocation(p.lifeProfileRef.current, getDeviceLocationFix());
        if (located) {
          p.lifeProfileRef.current = located;
          p.setLifeProfile(located);
        }
        p.hasHydratedRemoteRef.current = true;
        setSpircHydrated(true);
        p.setFirestoreReady(true);
        p.setFirestoreSynced(true);

        // The cloud state is applied: writes from here on must go out, not back into the queue.
        p.isLoadingSettingsRef.current = false;
        const seed = accountSeedPatch(cloudData ?? {});
        if (Object.keys(seed.patch).length > 0) void p.saveCloudUserSettingsImmediately(seed.patch);
        if (seed.expiredCompleted.length > 0) void deleteCloudCompleted(uid!, seed.expiredCompleted);

        if (located) void p.saveCloudUserSettingsImmediately({ lifeProfile: located });
        if (p.pendingPatchesBeforeHydrationRef.current.length > 0) {
          const queued = filterQueuedPatches(p.pendingPatchesBeforeHydrationRef.current, cloudData);
          p.pendingPatchesBeforeHydrationRef.current = [];
          for (const patch of queued) {
            void p.saveCloudUserSettingsImmediately(patch);
          }
        }

        try {
          const authPayload = getNativeCloudAuthPayload();
          const nativeBridge = getAndroidBridge();
          if (authPayload && nativeBridge?.setCloudAuth) nativeBridge.setCloudAuth(authPayload);
        } catch { /* ignore */ }

        try {
          const token = await getOrRefreshCalendarAccessToken();
          if (token) void deleteTasksVaultListIfPresent(token);
        } catch { /* ignore */ }
      } catch (err) {
        console.error('[CloudSync] Error applying cloud settings:', err);
      } finally {
        inFlight = false;
        if (isMounted) {
          p.setIsLoadingSettings(false);
          p.isLoadingSettingsRef.current = false;
        }
      }
    }

    const retryNow = () => { if (document.visibilityState !== 'hidden') void loadCloudSettings(); };
    window.addEventListener('online', retryNow);
    window.addEventListener('dayrhythm:network-recovered', retryNow);
    document.addEventListener('visibilitychange', retryNow);

    void loadCloudSettings();
    return () => {
      isMounted = false;
      window.clearTimeout(retryTimer);
      window.removeEventListener('online', retryNow);
      window.removeEventListener('dayrhythm:network-recovered', retryNow);
      document.removeEventListener('visibilitychange', retryNow);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.firebaseUser?.uid, p.firebaseUser?.isAnonymous, p.applyOrDefer]);
}
