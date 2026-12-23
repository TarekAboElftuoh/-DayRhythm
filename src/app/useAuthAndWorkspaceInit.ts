import type React from 'react';
import type { User } from 'firebase/auth';
import type {
  CreativeActivityItem,
  DynamicHabit,
  GmailDigestItem,
  GoogleCalendarEventItem,
  GoogleCalendarInfo,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  MemoryItem,
  PersistedChatMessage,
  SilentNotificationItem,
} from '../types/dayrhythm';
import type { OnePlusDeviceSettings } from '../firebase/typesAndDefaults';
import type { GoogleLinkState } from '../services/googleOfflineAccess';
import { useAuthBootstrap } from './useAuthBootstrap';
import { useGoogleLinkRenewal } from './useGoogleLinkRenewal';

export interface UseAuthAndWorkspaceInitParams {
  setAccountUid: (uid: string | null) => void;
  activeTimeZone: string;
  authUser: User | null;
  needsAuth: boolean;
  googleLinkState: GoogleLinkState;
  gmailNeedsReauth: boolean;
  hasHydratedGoogleDriveRef: React.MutableRefObject<boolean>;
  gmailRetryAttemptRef: React.MutableRefObject<number>;
  lastGmailAutoScanMsRef: React.MutableRefObject<number>;
  hasHydratedRemoteRef: React.MutableRefObject<boolean>;
  hasHydratedCloudChatRef: React.MutableRefObject<boolean>;
  syncedChatTextByIdRef: React.MutableRefObject<Map<string, string>>;
  cloudChatIdsRef: React.MutableRefObject<Set<string>>;
  setPermanentLinkActive: React.Dispatch<React.SetStateAction<boolean>>;
  setGoogleLinkState: React.Dispatch<React.SetStateAction<GoogleLinkState>>;
  onWorkspaceOnline: (syncedAtIso?: string) => void;
  setGoogleLastSyncedIso: React.Dispatch<React.SetStateAction<string>>;
  setGmailNeedsReauth: React.Dispatch<React.SetStateAction<boolean>>;
  setAuthUser: React.Dispatch<React.SetStateAction<User | null>>;
  setNeedsAuth: React.Dispatch<React.SetStateAction<boolean>>;
  setUseOfflineDemo: React.Dispatch<React.SetStateAction<boolean>>;
  setCalendarList: React.Dispatch<React.SetStateAction<GoogleCalendarInfo[]>>;
  setCalendarEvents: React.Dispatch<React.SetStateAction<GoogleCalendarEventItem[]>>;
  setGmailDigest: React.Dispatch<React.SetStateAction<GmailDigestItem[]>>;
  setGmailScannedCount: React.Dispatch<React.SetStateAction<number>>;
  setGmailLastSyncedIso: React.Dispatch<React.SetStateAction<string>>;
  setFirebaseUser: React.Dispatch<React.SetStateAction<User | null>>;
  setFirestoreReady: React.Dispatch<React.SetStateAction<boolean>>;
  setFirestoreSynced: React.Dispatch<React.SetStateAction<boolean>>;
  setMedications: React.Dispatch<React.SetStateAction<MedicationItem[]>>;
  setCreativeActivities: React.Dispatch<React.SetStateAction<CreativeActivityItem[]>>;
  setHabits: React.Dispatch<React.SetStateAction<DynamicHabit[]>>;
  setMemories: React.Dispatch<React.SetStateAction<MemoryItem[]>>;
  setLifeProfile: React.Dispatch<React.SetStateAction<LifeProfile>>;
  setDeviceSettings: React.Dispatch<React.SetStateAction<OnePlusDeviceSettings>>;
  setChatMessages: React.Dispatch<React.SetStateAction<PersistedChatMessage[]>>;
  setHydrationHistory: React.Dispatch<React.SetStateAction<HydrationDayLog[]>>;
  setSilentNotifications: React.Dispatch<React.SetStateAction<SilentNotificationItem[]>>;
  hydrateGoogleDriveOnce: (token?: string) => Promise<boolean>;
  refreshWorkspace: (tokenOverride?: string, options?: { forceGmail?: boolean }) => Promise<void>;
  fetchGmailDigest: (tokenOverride?: string, options?: { silent?: boolean }) => Promise<void>;
  clearGmailRetryTimers: () => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useAuthAndWorkspaceInit(p: UseAuthAndWorkspaceInitParams): void {
  useGoogleLinkRenewal(p);
  useAuthBootstrap(p);
}
