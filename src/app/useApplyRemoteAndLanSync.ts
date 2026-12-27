import type { AccountHydrationRef } from './accountHydration';
import { useCallback, useEffect, useRef, type MutableRefObject } from 'react';
import { shouldResumeRefresh } from '../utils/pullGesture';
import { triggerFirestoreRecovery } from '../firebase/errorAndRecovery';
import type { SyncedRhythmPayload } from '../firebase/typesAndDefaults';
import { applyRemotePayload, type ApplyRemoteFullCtx } from './applyRemote';
import { applyEntityDelta } from './applyEntityDelta';
import { markListsApplied, noteKnownListItem, noteKnownSettings } from './settingsOutbox';
import {
  isExtendedRemotePayload,
  isPlainRecord,
  isRemoteSyncPayload,
  type ExtendedRemotePayload,
  type RemoteSyncPayload,
} from './syncBoundaryGuards';

export interface UseApplyRemoteAndLanSyncParams {
  account: AccountHydrationRef;
  refreshWorkspace: (tokenOverride?: string, options?: { forceGmail?: boolean }) => Promise<void>;
  handleIncomingRemoteSyncRef: MutableRefObject<(signal: RemoteSyncPayload) => void>;
  clientIdRef: MutableRefObject<string>;
  localWriteLockUntilRef: MutableRefObject<number>;
  pendingRemoteRef: MutableRefObject<SyncedRhythmPayload | null>;
  pendingRemoteTimerRef: MutableRefObject<number | null>;
  isLoadingSettingsRef: MutableRefObject<boolean>;
  applyCtx: ApplyRemoteFullCtx;
  activeTimeZone: string;
}

export function useApplyRemoteAndLanSync(p: UseApplyRemoteAndLanSyncParams) {
  const {
    refreshWorkspace,
    handleIncomingRemoteSyncRef,
    clientIdRef,
    applyCtx,
    activeTimeZone,
  } = p;

  const refreshWorkspaceRef = useRef(refreshWorkspace);
  refreshWorkspaceRef.current = refreshWorkspace;

  const applyRemoteRef = useRef<(remote: ExtendedRemotePayload) => void>(() => {});
  const callRemoteSync = useCallback(
    (payload: RemoteSyncPayload) => handleIncomingRemoteSyncRef.current(payload),
    [handleIncomingRemoteSyncRef]
  );
  const callRefreshWorkspace = useCallback(() => refreshWorkspaceRef.current(), []);

  useEffect(() => {
    let lastVisibleAtMs = Date.now();
    let lastResumeRefreshMs = 0;
    const handleResumeSync = () => {
      if (document.visibilityState === 'visible') {
        const sleptMs = Date.now() - lastVisibleAtMs;
        lastVisibleAtMs = Date.now();
        triggerFirestoreRecovery(sleptMs > 45_000);
        if (shouldResumeRefresh(Date.now(), lastResumeRefreshMs)) {
          lastResumeRefreshMs = Date.now();
          void callRefreshWorkspace();
        }
      } else {
        lastVisibleAtMs = Date.now();
      }
    };
    const handleOnline = () => {
      triggerFirestoreRecovery(true);
      void callRefreshWorkspace();
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleResumeSync);
    window.addEventListener('dayrhythm:network-recovered', handleOnline);
    document.addEventListener('visibilitychange', handleResumeSync);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleResumeSync);
      window.removeEventListener('dayrhythm:network-recovered', handleOnline);
      document.removeEventListener('visibilitychange', handleResumeSync);
    };
  }, [callRefreshWorkspace]);

  const applyCtxRef = useRef(applyCtx);
  applyCtxRef.current = applyCtx;

  const applyRemote = useCallback(
    (remote: ExtendedRemotePayload) => {
      const session = p.account.current;
      applyRemotePayload(remote, { ...applyCtxRef.current, accountUid: session?.uid });
      if (session && (remote.memories || remote.creativeActivities)) markListsApplied(session.uid);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeTimeZone]
  );
  applyRemoteRef.current = applyRemote;

  // Remote state applies immediately: Spirc is authoritative and Firestore snapshots are version-gated upstream.
  const applyOrDefer = applyRemote;

  const lastAppliedTasksSyncMsRef = useRef<number>(0);

  useEffect(() => {
    const processIncomingObj = (data: Record<string, unknown>) => {
      const session = p.account.current;
      if (!session) return;
      const settingsObj = isPlainRecord(data.settings) ? data.settings : undefined;
      const senderId = data.clientId || settingsObj?.originClientId;
      if (senderId === clientIdRef.current) return;
      if (settingsObj) {
        if (isExtendedRemotePayload(settingsObj) && data.uid === session.uid) {
          session.legacy(settingsObj, typeof senderId === 'string' ? senderId : '', (patch) => {
            if (isExtendedRemotePayload(patch)) applyRemoteRef.current(patch);
          });
        }
      } else if (data.uid === session.uid && isRemoteSyncPayload(data)) {
        callRemoteSync(data);
      }
    };

    const handleNativeWsSync = (ev: Event) => {
      try {
        const detail = (ev as CustomEvent<string>).detail;
        if (typeof detail === 'string') {
          const parsed = JSON.parse(detail);
          if (parsed && typeof parsed === 'object') {
            // Windows host forwards binary Spirc frames as base64: hand them to the Spirc client (HLC + dedupe).
            if (typeof parsed.spircFrameB64 === 'string') {
              window.dispatchEvent(new CustomEvent('dayrhythm:spirc-frame', {
                detail: { uid: parsed.uid, socketUrl: parsed.socketUrl, bytes: parsed.spircFrameB64 },
              }));
            } else {
              processIncomingObj(parsed);
            }
          }
        }
      } catch {
        // ignore malformed native WS payload
      }
    };

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel('dayrhythm_sync');
        bc.onmessage = (event) => {
          if (event.data && typeof event.data === 'object') processIncomingObj(event.data);
        };
      } catch {
        // BroadcastChannel unsupported or blocked
      }
    }

    window.addEventListener('dayrhythm:ws-sync', handleNativeWsSync);
    return () => {
      window.removeEventListener('dayrhythm:ws-sync', handleNativeWsSync);
      bc?.close();
    };
  }, [callRemoteSync, clientIdRef, p.account]);

  const applyOrDeferRef = useRef(applyOrDefer);
  useEffect(() => {
    applyOrDeferRef.current = applyOrDefer;
  }, [applyOrDefer]);

  // v2 per-entity reducer: patches one entity instead of running the full applyRemotePayload.
  const applyEntityDeltaRef = useRef<(entityId: string, payload: Record<string, unknown>, deleted: boolean, timestampMs?: number) => boolean>(() => false);
  applyEntityDeltaRef.current = (entityId, payload, deleted, timestampMs) => {
    const uid = p.account.current?.uid;
    const applied = applyEntityDelta(entityId, payload, deleted, {
      ...applyCtxRef.current,
      applySetting: (patch) => {
        if (!isExtendedRemotePayload(patch)) return;
        applyRemoteRef.current(patch);
        if (uid && (patch.memories || patch.creativeActivities)) noteKnownSettings(uid, patch);
      },
      onWorkspaceSignal: (signal) => {
        if (isRemoteSyncPayload(signal)) callRemoteSync(signal);
      },
    }, timestampMs);
    if (uid && applied && entityId.startsWith('memory:')) {
      const id = entityId.slice('memory:'.length);
      noteKnownListItem(uid, 'memories', id, applyCtxRef.current.memoriesRef.current.find((m) => m.id === id) ?? null);
    }
    return applied;
  };

  return {
    applyRemote,
    applyRemoteRef,
    applyEntityDeltaRef,
    applyOrDefer,
    applyOrDeferRef,
    lastAppliedTasksSyncMsRef,
    callRemoteSync,
  };
}
