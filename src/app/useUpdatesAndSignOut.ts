import { removeQueuedAlerts } from './alertQueue';
import { isUpdateBusy } from './bridgePayloads';
import type { AccountHydrationRef } from './accountHydration';
import { clearSettingsOutboxes, uploadBeforeSignOut } from './signOutCleanup';
import { runAppUpdateCheck } from './runAppUpdateCheck';
import { useCallback, useEffect } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type {
  CreativeActivityItem,
  DualStreaks,
  DynamicHabit,
  GmailDigestItem,
  GoogleCalendarEventItem,
  GoogleCalendarInfo,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  MemoryItem,
  PeriodicRitualStatus,
  PersistedChatMessage,
  PhoneBatteryTelemetry,
  SharedChangelogEntry,
  SilentNotificationItem,
} from '../types/dayrhythm';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { GoogleLinkState } from '../services/googleOfflineAccess';
import { DEFAULT_CREATIVE_ACTIVITIES, DEFAULT_DEVICE_SETTINGS, DEFAULT_HABITS, DEFAULT_MEDICATIONS, DEFAULT_MEMORIES, type OnePlusDeviceSettings } from '../firebase/typesAndDefaults';
import { DEFAULT_LIFE_PROFILE } from '../engines/lifeRhythmEngine';
import { signInWithGoogleCalendar, signOutGoogleCalendar } from '../services/googleCalendarAuth';
import { getAndroidBridge, getWindowsWebView } from '../services/nativeBridgeTypes';
import { checkForGitHubReleaseUpdate, type UpdateCheckResult } from '../services/updateCheckService';
import { buildInitialHydrationHistory } from '../utils/appHelpers/hydration';
import { clearAllPersonalLocalStorage, WELCOME_MESSAGE } from '../utils/appHelpers/storage';

export interface UseUpdatesAndSignOutParams {
  account: AccountHydrationRef;
  /** Holds a write the burst limiter has not passed on yet. */
  pendingBurstPatchRef: React.MutableRefObject<object | null>;
  activeTimeZone: string;
  hasHydratedRemoteRef: React.MutableRefObject<boolean>;
  hasHydratedCloudChatRef: React.MutableRefObject<boolean>;
  syncedChatTextByIdRef: React.MutableRefObject<Map<string, string>>;
  cloudChatIdsRef: React.MutableRefObject<Set<string>>;
  gpsFirstAttemptedRef: React.MutableRefObject<boolean>;
  setIsCheckingUpdates: React.Dispatch<React.SetStateAction<boolean>>;
  setAvailableUpdate: React.Dispatch<React.SetStateAction<UpdateCheckResult | null>>;
  setIsLoggingIn: React.Dispatch<React.SetStateAction<boolean>>;
  setAuthUser: React.Dispatch<React.SetStateAction<User | null>>;
  setNeedsAuth: React.Dispatch<React.SetStateAction<boolean>>;
  setUseOfflineDemo: React.Dispatch<React.SetStateAction<boolean>>;
  setLocationResolutionState: React.Dispatch<React.SetStateAction<'idle' | 'resolving_gps' | 'gps_locked' | 'timezone_fallback'>>;
  setGoogleLinkState: React.Dispatch<React.SetStateAction<GoogleLinkState>>;
  setGoogleLastSyncedIso: React.Dispatch<React.SetStateAction<string>>;
  setCalendarList: React.Dispatch<React.SetStateAction<GoogleCalendarInfo[]>>;
  setCalendarEvents: React.Dispatch<React.SetStateAction<GoogleCalendarEventItem[]>>;
  setGmailDigest: React.Dispatch<React.SetStateAction<GmailDigestItem[]>>;
  setGmailScannedCount: React.Dispatch<React.SetStateAction<number>>;
  setGmailError: React.Dispatch<React.SetStateAction<string>>;
  setGmailNeedsReauth: React.Dispatch<React.SetStateAction<boolean>>;
  setMedications: React.Dispatch<React.SetStateAction<MedicationItem[]>>;
  setCreativeActivities: React.Dispatch<React.SetStateAction<CreativeActivityItem[]>>;
  setHabits: React.Dispatch<React.SetStateAction<DynamicHabit[]>>;
  setMemories: React.Dispatch<React.SetStateAction<MemoryItem[]>>;
  setLifeProfile: React.Dispatch<React.SetStateAction<LifeProfile>>;
  setDeviceSettings: React.Dispatch<React.SetStateAction<OnePlusDeviceSettings>>;
  setChatMessages: React.Dispatch<React.SetStateAction<PersistedChatMessage[]>>;
  setSilentNotifications: React.Dispatch<React.SetStateAction<SilentNotificationItem[]>>;
  setPeriodicRituals: React.Dispatch<React.SetStateAction<PeriodicRitualStatus[]>>;
  setChangelog: React.Dispatch<React.SetStateAction<SharedChangelogEntry[]>>;
  setPhoneBattery: React.Dispatch<React.SetStateAction<PhoneBatteryTelemetry | null>>;
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>;
  setStreaks: React.Dispatch<React.SetStateAction<DualStreaks>>;
  setHydrationHistory: React.Dispatch<React.SetStateAction<HydrationDayLog[]>>;
  refreshWorkspace: (tokenOverride?: string, options?: { forceGmail?: boolean }) => Promise<void>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useUpdatesAndSignOut(p: UseUpdatesAndSignOutParams) {
  useEffect(() => {
    const onUpdateStatus = (evt: Event) => {
      const detail = (evt as CustomEvent<{ status?: string; state?: string; message?: string }>).detail;
      if (!detail) return;
      p.setIsCheckingUpdates(isUpdateBusy(detail));
      if (detail.status === 'up_to_date') p.setAvailableUpdate(null); // drop a stale banner
      if (detail.message) p.showToast(detail.message);
    };
    window.addEventListener('dayrhythm:update-status', onUpdateStatus);
    return () => window.removeEventListener('dayrhythm:update-status', onUpdateStatus);
  }, [p.setAvailableUpdate, p.setIsCheckingUpdates, p.showToast]);

  useEffect(() => {
    if (getAndroidBridge()?.checkForUpdates || getWindowsWebView()?.postMessage) return;

    let cancelled = false;
    const check = () => {
      void checkForGitHubReleaseUpdate().then((res) => {
        if (!cancelled && res) p.setAvailableUpdate(res.hasUpdate ? res : null);
      });
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') check();
    };
    check();
    document.addEventListener('visibilitychange', onVisibilityChange);
    const intervalId = window.setInterval(check, 60 * 60 * 1000);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [p.setAvailableUpdate]);

  const handleCheckAppUpdates = useCallback(() => {
    runAppUpdateCheck(p);
  }, [p.setAvailableUpdate, p.setIsCheckingUpdates, p.showToast]);

  const handleGoogleSignIn = useCallback(async () => {
    p.setIsLoggingIn(true);
    try {
      const result = await signInWithGoogleCalendar();
      if (result) {
        p.setAuthUser(result.user);
        p.setNeedsAuth(false);
        p.setUseOfflineDemo(false);
        await p.refreshWorkspace(result.accessToken, { forceGmail: true });
        p.showToast('تم ربط حساب Google ✓', 'success');
      }
    } catch (err: unknown) {
      p.showToast(err instanceof Error ? err.message : 'تعذر تسجيل الدخول بحساب Google.', 'error');
      throw err;
    } finally {
      p.setIsLoggingIn(false);
    }
  }, [p.refreshWorkspace, p.setAuthUser, p.setIsLoggingIn, p.setNeedsAuth, p.setUseOfflineDemo, p.showToast]);

  const handleGoogleSignOut = useCallback(async () => {
    const session = p.account.current;
    const saved = !p.pendingBurstPatchRef.current && await uploadBeforeSignOut(session);
    await signOutGoogleCalendar();
    clearAllPersonalLocalStorage();
    const editsKept = clearSettingsOutboxes(saved && session ? session.uid : null);
    p.hasHydratedRemoteRef.current = false;
    p.hasHydratedCloudChatRef.current = false;
    p.syncedChatTextByIdRef.current.clear();
    p.cloudChatIdsRef.current.clear();
    p.gpsFirstAttemptedRef.current = false;
    p.setLocationResolutionState('idle');
    p.setAuthUser(null);
    p.setNeedsAuth(true);
    p.setGoogleLinkState('online');
    p.setGoogleLastSyncedIso('');
    p.setCalendarList([]);
    p.setCalendarEvents([]);
    p.setGmailDigest([]);
    p.setGmailScannedCount(0);
    p.setGmailError('');
    p.setGmailNeedsReauth(false);
    p.setMedications(DEFAULT_MEDICATIONS);
    p.setCreativeActivities(DEFAULT_CREATIVE_ACTIVITIES);
    p.setHabits(DEFAULT_HABITS);
    p.setMemories(DEFAULT_MEMORIES);
    p.setLifeProfile(DEFAULT_LIFE_PROFILE);
    p.setDeviceSettings(DEFAULT_DEVICE_SETTINGS);
    p.setChatMessages([WELCOME_MESSAGE]);
    p.setSilentNotifications([]);
    p.setPeriodicRituals([]);
    p.setChangelog([]);
    p.setPhoneBattery(null);
    removeQueuedAlerts(() => true);
    p.setPersistentAlert(null);
    p.setStreaks({ dailyCommitmentDays: 0, dailyCommitmentDoneToday: false, waterTargetDays: 0, waterTargetDoneToday: false });
    p.setHydrationHistory(buildInitialHydrationHistory(10, p.activeTimeZone));
    if (editsKept) p.showToast('تم تسجيل الخروج. بقيت على هذا الجهاز تعديلات لم تصل للسحابة، وستُرفع عند دخولك بالحساب نفسه.', 'warning');
    else p.showToast('تم تسجيل الخروج ومسح بياناتك من هذا الجهاز ✓', 'success');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.activeTimeZone, p.showToast]);

  return { handleCheckAppUpdates, handleGoogleSignIn, handleGoogleSignOut };
}
