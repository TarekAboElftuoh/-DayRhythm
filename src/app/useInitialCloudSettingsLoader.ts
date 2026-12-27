import { accountCacheId, type AccountHydrationRef } from './accountHydration';
import { isExtendedRemotePayload } from './syncBoundaryGuards';
import { persistToNativeSqlite, SPIRC_ENTITY } from '../services/spircClient';
import { useEffect } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import { getNativeCloudAuthPayload } from '../firebase/core';
import { getAndroidBridge } from '../services/nativeBridgeTypes';
import type { SyncedRhythmPayload } from '../firebase/typesAndDefaults';
import { deleteCloudCompleted, fetchCloudUserSettings } from '../services/cloudState/hydrationAndSettings';
import type { UserSettingsPayload } from '../services/cloudState/types';
import { ACCOUNT_UID_STORAGE_KEY, accountSeedPatch } from './accountSeed';
import { filterQueuedPatches, getDeviceLocationFix, overlayDeviceLocation } from './hydrationMerge';
import { setSpircHydrated } from '../services/spirc/entityBus';
import { noteKnownSettings, overlaySettingsOutbox, pruneSettingsOutbox, seedKnownSettings, withoutOutboxFields } from './settingsOutbox';
import { refreshQueuedMeds } from './useMergedMedsPush';
import { awaitNetworkRecovery } from '../firebase/errorAndRecovery';
import { noteAccount, noteHydrated, noteReadFailure } from '../services/cloudState/syncDiagnostics';
import type { LifeProfile } from '../types/dayrhythm';

export interface UseInitialCloudSettingsLoaderParams {
  account: AccountHydrationRef;
  firebaseUser: User | null;
  setIsLoadingSettings: React.Dispatch<React.SetStateAction<boolean>>;
  isLoadingSettingsRef: React.MutableRefObject<boolean>;
  hasHydratedRemoteRef: React.MutableRefObject<boolean>;
  lastFirestoreUpdatedAtRef: React.MutableRefObject<number>;
  setFirestoreReady: React.Dispatch<React.SetStateAction<boolean>>;
  setFirestoreSynced: React.Dispatch<React.SetStateAction<boolean>>;
  applyOrDeferRef: React.MutableRefObject<(remote: SyncedRhythmPayload) => void>;
  pendingPatchesBeforeHydrationRef: React.MutableRefObject<Array<Partial<UserSettingsPayload>>>;
  saveCloudUserSettingsImmediately: (patch?: Partial<UserSettingsPayload>) => Promise<void>;
  localWriteLockUntilRef: React.MutableRefObject<number>;
  lifeProfileRef: React.MutableRefObject<LifeProfile>;
  setLifeProfile: React.Dispatch<React.SetStateAction<LifeProfile>>;
}

/** Sessions that already showed Firestore's cached copy: a retry must not put it back over newer edits. */
const cacheApplied = new WeakSet<object>();

export function useInitialCloudSettingsLoader(p: UseInitialCloudSettingsLoaderParams): void {
  useEffect(() => {
    const current = p.account.current;
    if (!current || current.uid !== p.firebaseUser?.uid) return;
    const session = current;
    const isCurrent = () => isMounted && p.account.current === session;
    p.lastFirestoreUpdatedAtRef.current = 0;

    let isMounted = true;
    let inFlight = false;
    let loaded = session.ready;
    let failures = 0;
    let retryTimer: number | undefined;
    if (loaded) return;
    noteAccount(session.uid, Boolean(p.firebaseUser?.isAnonymous));
    noteHydrated(false);
    p.hasHydratedRemoteRef.current = false;
    setSpircHydrated(false);
    p.setIsLoadingSettings(true);
    p.isLoadingSettingsRef.current = true;

    async function loadCloudSettings() {
      if (!isCurrent() || inFlight || loaded) return;
      inFlight = true;
      window.clearTimeout(retryTimer);
      try {
        let cloudData: UserSettingsPayload | null;
        try {
          // A disable/enableNetwork cycle in flight serves cache-only reads: wait it out first.
          await awaitNetworkRecovery();
          if (!isCurrent()) return;
          cloudData = await fetchCloudUserSettings(session.uid, (cached) => {
            if (!isCurrent() || cacheApplied.has(session)) return;
            seedKnownSettings(session.uid, cached);
            const { data } = overlaySettingsOutbox(session.uid, cached);
            if (!isExtendedRemotePayload(data)) return;
            cacheApplied.add(session);
            p.applyOrDeferRef.current(data);
          });
        } catch (err) {
          // Unknown cloud state: stay unhydrated (no seeding, patches stay queued) and try again.
          console.warn('[CloudSync] Cloud read failed, will retry:', err);
          noteReadFailure(err, failures + 1);
          if (isCurrent()) retryTimer = window.setTimeout(() => void loadCloudSettings(), Math.min(60_000, 2_000 * 2 ** failures++));
          return;
        }
        if (!isCurrent()) return;
        p.localWriteLockUntilRef.current = 0;
        // Offline edits go on top of the cloud copy before anything is applied.
        const pending = cloudData ? overlaySettingsOutbox(session.uid, cloudData) : null;
        session.applyBaseline({ ...pending?.data }, (patch) => {
          if (isExtendedRemotePayload(patch)) p.applyOrDeferRef.current(patch);
        });
        if (cloudData) {
          pruneSettingsOutbox(session.uid, cloudData);
          noteKnownSettings(session.uid, cloudData);
        }
        if (cloudData) {
          const now = Date.now();
          persistToNativeSqlite(accountCacheId(session.uid), SPIRC_ENTITY.STATE_V3, now, '', now, false, cloudData);
        }
        // Account profile first, then only this device's fresh location fields on top.
        const located = overlayDeviceLocation(p.lifeProfileRef.current, getDeviceLocationFix());
        if (located) {
          p.lifeProfileRef.current = located;
          p.setLifeProfile(located);
        }
        loaded = true;
        noteHydrated(true);
        p.hasHydratedRemoteRef.current = true;
        setSpircHydrated(true);
        p.setFirestoreReady(true);
        p.setFirestoreSynced(Boolean(cloudData));

        // The cloud state is applied: writes from here on must go out, not back into the queue.
        p.isLoadingSettingsRef.current = false;
        const seed = accountSeedPatch(cloudData ?? {}, undefined, session.uid);
        try { localStorage.setItem(ACCOUNT_UID_STORAGE_KEY, session.uid); } catch { /* ignore */ }
        if (Object.keys(seed.patch).length > 0) void p.saveCloudUserSettingsImmediately(seed.patch);
        if (seed.expiredCompleted.length > 0) void deleteCloudCompleted(session.uid, seed.expiredCompleted);

        if (located) void p.saveCloudUserSettingsImmediately({ lifeProfile: located });
        if (p.pendingPatchesBeforeHydrationRef.current.length > 0) {
          const queued = filterQueuedPatches(p.pendingPatchesBeforeHydrationRef.current, cloudData)
            .map((patch) => (cloudData ? withoutOutboxFields(patch, cloudData, pending?.fields ?? []) : patch))
            .filter((patch) => Object.keys(patch).length > 0);
          p.pendingPatchesBeforeHydrationRef.current = [];
          // Offline retries queue the same list again and again: send each distinct patch once.
          const unique = new Map(queued.map(refreshQueuedMeds).map((patch) => [JSON.stringify(patch), patch]));
          for (const patch of unique.values()) void p.saveCloudUserSettingsImmediately(patch);
        }

        if (pending?.fields.length) {
          // One patch: split writes would separate values that belong together (fasting choice and its date).
          const patch: Partial<UserSettingsPayload> = Object.fromEntries(
            Object.entries(pending.data).filter(([key]) => pending.fields.includes(key)));
          if (patch.lifeProfile) patch.lifeProfile = { ...patch.lifeProfile, ...getDeviceLocationFix() };
          void p.saveCloudUserSettingsImmediately(patch);
        }

        try {
          const authPayload = getNativeCloudAuthPayload();
          const nativeBridge = getAndroidBridge();
          if (authPayload && nativeBridge?.setCloudAuth) nativeBridge.setCloudAuth(authPayload);
        } catch { /* ignore */ }
      } catch (err) {
        console.error('[CloudSync] Error applying cloud settings:', err);
        if (isCurrent() && !loaded) retryTimer = window.setTimeout(() => void loadCloudSettings(), 2000);
      } finally {
        inFlight = false;
        if (isCurrent() && loaded) {
          p.setIsLoadingSettings(false);
          p.isLoadingSettingsRef.current = false;
        }
      }
    }

    // Foreground / back online: forget the backoff so the next attempt is immediate.
    const retryNow = () => {
      if (document.visibilityState === 'hidden') return;
      failures = 0;
      void loadCloudSettings();
    };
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
  }, [p.firebaseUser?.uid, p.account]);
}
