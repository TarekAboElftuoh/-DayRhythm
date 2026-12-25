import { selectBrokerAccount } from '../services/api/transport';
import { transitionAccount, type AccountHydrationRef } from './accountHydration';
import { setSpircHydrated } from '../services/spirc/entityBus';
import { useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { DeletedWorkspaceSnapshot } from '../types/dayrhythm';
import type { TasksVaultPayload } from '../types/appTypes';
import type { SpircClusterHandle } from '../services/spircClient';
import type { UserSettingsPayload } from '../services/cloudState/types';
import type { SyncedRhythmPayload } from '../firebase/typesAndDefaults';
import { resolveMyDeviceId } from '../utils/deviceHelpers';
import type { GoogleLinkState } from '../services/googleOfflineAccess';
import { deriveAuthStatus, readAuthHint } from '../services/authHint';
import {
  resetSyncStatus, setFirestoreSynced, setGoogleDriveSynced, setGoogleLastSyncedIso, setIsSyncingGoogleDrive, triggerSyncPulse,
} from './stores/syncStatusStore';

/** Auth, cloud-write bookkeeping and cross-device refs. Sync status lives in `syncStatusStore`; only its setters pass through here. */
export function useCoreSyncState() {
  const [needsAuth, setNeedsAuth] = useState(() => !readAuthHint());
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [firestoreReady, setFirestoreReady] = useState(false);
  useState(resetSyncStatus);
  const hasHydratedGoogleDriveRef = useRef(false);
  const isSavingGoogleDriveRef = useRef(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [googleLinkState, setGoogleLinkState] = useState<GoogleLinkState>(() =>
    typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online'
  );
  const [isRefreshingWorkspaceToken, setIsRefreshingWorkspaceToken] = useState(false);

  const clientIdRef = useRef<string>(resolveMyDeviceId());
  const wsRef = useRef<WebSocket | null>(null);
  const seenSyncOpIdsRef = useRef<Set<string>>(new Set());
  const restoredOpIdsRef = useRef<Set<string>>(new Set());
  const wasInPrayerSanctuaryRef = useRef<boolean>(false);
  const [lastDeletedWorkspaceItem, setLastDeletedWorkspaceItem] = useState<DeletedWorkspaceSnapshot | null>(null);
  const [isLoadingSettings, setIsLoadingSettings] = useState<boolean>(true);
  const isLoadingSettingsRef = useRef<boolean>(true);
  const hasHydratedRemoteRef = useRef(false);
  const localWriteLockUntilRef = useRef<number>(0);
  const lastServerFieldsRef = useRef<Record<string, string>>({});
  const pendingRemoteRef = useRef<SyncedRhythmPayload | null>(null);
  const lastServerAppSettingsRef = useRef<string>('');
  const [cloudPausedUntil, setCloudPausedUntil] = useState(0);
  const pendingRemoteTimerRef = useRef<number | null>(null);
  const pushToTasksVaultRef = useRef<(patch?: Partial<TasksVaultPayload>) => Promise<void>>(() => Promise.resolve());
  const spircClusterRef = useRef<SpircClusterHandle | null>(null);
  const lastScheduledAlarmsJsonRef = useRef<string>('');
  const lastSyncedCloudAlarmsJsonRef = useRef<string>('');
  const recentCloudWriteTimestampsRef = useRef<number[]>([]);
  const pendingBurstFlushTimerRef = useRef<number | null>(null);
  const pendingBurstPatchRef = useRef<Partial<UserSettingsPayload> | null>(null);
  const saveCloudUserSettingsRef = useRef<(patch?: Partial<UserSettingsPayload>) => Promise<void>>(() => Promise.resolve());
  const lastSpircFullStateRef = useRef<Record<string, unknown>>({});
  const pendingPatchesBeforeHydrationRef = useRef<Array<Partial<TasksVaultPayload>>>([]);
  const handleToggleMedicationRef = useRef<(id: string, doseTime24?: string, options?: { fromRemote?: boolean; dateIso?: string }) => void>(() => {});
  const handleLogWaterCupRef = useRef<(options?: { fromRemote?: boolean; waterOpId?: string; dateKey?: string; slotIndex?: number }) => void>(() => {});

  const account: AccountHydrationRef = useRef(null);
  const setAccountUid = (uid: string | null) => transitionAccount(account, uid, () => {
    setSpircHydrated(false);
    selectBrokerAccount(uid);
    hasHydratedRemoteRef.current = false;
    hasHydratedGoogleDriveRef.current = false;
    isLoadingSettingsRef.current = Boolean(uid);
    setIsLoadingSettings(Boolean(uid));
    setFirestoreReady(false);
    setFirestoreSynced(false);
    setGoogleDriveSynced(false);
    spircClusterRef.current?.close();
    spircClusterRef.current = null;
    seenSyncOpIdsRef.current.clear();
    restoredOpIdsRef.current.clear();
    lastServerFieldsRef.current = {};
    localWriteLockUntilRef.current = 0;
    pendingRemoteRef.current = null;
    if (pendingRemoteTimerRef.current !== null) window.clearTimeout(pendingRemoteTimerRef.current);
    pendingRemoteTimerRef.current = null;
    lastServerAppSettingsRef.current = '';
    lastSpircFullStateRef.current = {};
    lastScheduledAlarmsJsonRef.current = '';
    lastSyncedCloudAlarmsJsonRef.current = '';
    recentCloudWriteTimestampsRef.current = [];
    pendingPatchesBeforeHydrationRef.current = [];
    pendingBurstPatchRef.current = null;
    if (pendingBurstFlushTimerRef.current !== null) window.clearTimeout(pendingBurstFlushTimerRef.current);
    pendingBurstFlushTimerRef.current = null;
  });

  return {
    account, setAccountUid,
    needsAuth, setNeedsAuth, authStatus: deriveAuthStatus(needsAuth, Boolean(authUser)), authUser, setAuthUser, firebaseUser, setFirebaseUser,
    firestoreReady, setFirestoreReady, setFirestoreSynced, setGoogleDriveSynced, setIsSyncingGoogleDrive, triggerSyncPulse,
    hasHydratedGoogleDriveRef, isSavingGoogleDriveRef, isLoggingIn, setIsLoggingIn,
    googleLinkState, setGoogleLinkState, setGoogleLastSyncedIso,
    workspaceTokenExpired: googleLinkState === 'revoked', isRefreshingWorkspaceToken, setIsRefreshingWorkspaceToken,
    clientIdRef, wsRef, seenSyncOpIdsRef, restoredOpIdsRef, wasInPrayerSanctuaryRef,
    lastDeletedWorkspaceItem, setLastDeletedWorkspaceItem, isLoadingSettings, setIsLoadingSettings,
    isLoadingSettingsRef, hasHydratedRemoteRef, localWriteLockUntilRef, lastServerFieldsRef,
    pendingRemoteRef, lastServerAppSettingsRef, cloudPausedUntil, setCloudPausedUntil,
    pendingRemoteTimerRef, pushToTasksVaultRef, spircClusterRef, lastScheduledAlarmsJsonRef,
    lastSyncedCloudAlarmsJsonRef, recentCloudWriteTimestampsRef, pendingBurstFlushTimerRef,
    pendingBurstPatchRef, saveCloudUserSettingsRef, lastSpircFullStateRef,
    pendingPatchesBeforeHydrationRef, handleToggleMedicationRef, handleLogWaterCupRef,
  };
}
