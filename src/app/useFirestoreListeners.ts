import { isExtendedRemotePayload } from './syncBoundaryGuards';
import type { AccountHydrationRef } from './accountHydration';
import type { LogWaterCupOptions } from './useHydrationHandlers';
import { useEffect } from 'react';
import { cancelVibration } from '../services/hapticBridge';
import type React from 'react';
import type { User } from 'firebase/auth';
import type {
  LifeProfile,
  DeletedWorkspaceSnapshot,
  TaskSoundCategory,
} from '../types/dayrhythm';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { SyncedRhythmPayload } from '../firebase/typesAndDefaults';
import { subscribeToCloudLiveSignals } from '../services/cloudState/liveSignals';
import { subscribeToUserDocument } from '../services/cloudState/userDocAndVault';
import type { UserSettingsPayload } from '../services/cloudState/types';
import { stopContinuousAlert, stopSmartChargeCompleteAlert } from '../engines/audioEngine';
import { stopNativeAlerts } from '../utils/deviceHelpers';
import { alertRef } from './nativeCard';
import { addDismissedKeys } from './alarmOccurrenceGuard';
import { shouldCloseActive, type ActiveAlertRef } from './alertMatch';
import { applyRemoteAlertConfirmation, claimSyncOpId, shouldSuppressRemoteHabitOnAndroid } from './remoteAlertSignals';
import { readOptBoolean, readOptNumber, readOptString } from './syncBoundaryGuards';
import { useInitialCloudSettingsLoader } from './useInitialCloudSettingsLoader';
import { completedKey, todayStamp } from '../utils/completedStore';
import { dismissedBlockDay } from './dismissedBlockDay';

export interface UseFirestoreListenersParams {
  firebaseUser: User | null;
  account: AccountHydrationRef;
  clientIdRef: React.MutableRefObject<string>;
  persistentAlertRef: React.RefObject<ActiveAlertRef | null>;
  seenSyncOpIdsRef: React.MutableRefObject<Set<string>>;
  acknowledgedBlockIdsRef: React.MutableRefObject<Set<string>>;
  isLoadingSettingsRef: React.MutableRefObject<boolean>;
  hasHydratedRemoteRef: React.MutableRefObject<boolean>;
  lastFirestoreUpdatedAtRef: React.MutableRefObject<number>;
  pendingPatchesBeforeHydrationRef: React.MutableRefObject<Array<Partial<UserSettingsPayload>>>;
  applyOrDeferRef: React.MutableRefObject<(remote: SyncedRhythmPayload) => void>;
  handleIncomingRemoteSyncRef: React.MutableRefObject<(payload: {
    opId?: string;
    clientId?: string;
    timestampMs?: number;
    scope?: string;
    action?: string;
    undoSnapshot?: DeletedWorkspaceSnapshot;
    extra?: Record<string, unknown>;
  }) => void>;
  handleLogWaterCupRef: React.MutableRefObject<(opts?: LogWaterCupOptions) => void>;
  handleToggleMedicationRef: React.MutableRefObject<(medId: string, doseTime?: string, opts?: { fromRemote?: boolean; dateIso?: string }) => void>;
  showToastRef: React.MutableRefObject<(msg: string) => void>;
  saveCloudUserSettingsImmediately: (patch?: Partial<UserSettingsPayload>) => Promise<void>;
  setSmartChargeAudioActive: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveAudioAlert: React.Dispatch<React.SetStateAction<{ id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null>>;
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>;
  setAlarmRinging: React.Dispatch<React.SetStateAction<boolean>>;
  setCompletedOverrides: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setIsLoadingSettings: React.Dispatch<React.SetStateAction<boolean>>;
  setFirestoreReady: React.Dispatch<React.SetStateAction<boolean>>;
  setFirestoreSynced: React.Dispatch<React.SetStateAction<boolean>>;
  localWriteLockUntilRef: React.MutableRefObject<number>;
  lifeProfileRef: React.MutableRefObject<LifeProfile>;
  setLifeProfile: React.Dispatch<React.SetStateAction<LifeProfile>>;
}

export function useFirestoreListeners(p: UseFirestoreListenersParams): void {
  useEffect(() => {
    const session = p.account.current;
    if (!session || session.uid !== p.firebaseUser?.uid) return;
    const { uid } = session;
    const isCurrent = () => p.account.current === session;

    const closeActiveAlert = (stopVib = false) => {
      stopContinuousAlert();
      stopSmartChargeCompleteAlert();
      stopNativeAlerts(alertRef(p.persistentAlertRef.current));
      if (stopVib) cancelVibration();
      p.setSmartChargeAudioActive(false);
      p.setActiveAudioAlert(null);
      p.setPersistentAlert(null);
      p.setAlarmRinging(false);
    };

    const unsubscribe = subscribeToUserDocument(
      uid,
      (remote) => {
        if (!isCurrent()) return;
        if (Array.isArray(remote.dismissedKeys)) {
          addDismissedKeys(remote.dismissedKeys);
        }
        const sig = remote.syncSignal;
        if (sig && sig.clientId !== p.clientIdRef.current) {
          if (sig.scope === 'alarm_dismiss') {
            const sigTs = sig.timestampMs || 0;
            const sigOccKeyEarly = (sig.extra as { occurrenceKey?: unknown } | undefined)?.occurrenceKey;
            // Keyed dismissals are idempotent by occurrenceKey; only unkeyed ones need the time window.
            const isFresh = typeof sigOccKeyEarly === 'string' && sigOccKeyEarly.length > 0
              ? true
              : sigTs > 0 && Math.abs(Date.now() - sigTs) <= 300_000;
            const sigOpId = sig.opId || `dism_${sigTs}_${sig.clientId}`;
            if (isFresh && !claimSyncOpId(p.seenSyncOpIdsRef.current, sigOpId)) {
              const extraSig = sig.extra as Record<string, unknown> | undefined;
              const sigAlertId = typeof extraSig?.alertId === 'string' ? extraSig.alertId : undefined;
              const sigOccKey = typeof extraSig?.occurrenceKey === 'string' ? extraSig.occurrenceKey : undefined;
              const shouldDismissActive = shouldCloseActive(p.persistentAlertRef.current, {
                occurrenceKey: sigOccKey, alertId: sigAlertId, action: sig.action, timestampMs: sigTs,
                doseTime24: typeof extraSig?.doseTime24 === 'string' ? extraSig.doseTime24 : undefined,
              });
              if (shouldDismissActive) closeActiveAlert();
              if (sigOccKey) addDismissedKeys([sigOccKey]);
              applyRemoteAlertConfirmation({
                action: sig.action,
                extra: extraSig,
                fallbackOpId: sigOpId,
                occurrenceKey: sigOccKey,
                alertId: sigAlertId,
                logWaterCup: (opts) => p.handleLogWaterCupRef.current(opts),
                toggleMedication: (medId, doseTime, opts) => p.handleToggleMedicationRef.current(medId, doseTime, opts),
              });
            }
          } else {
            p.handleIncomingRemoteSyncRef.current(sig);
          }
        }

        session.firestore({ ...remote }, (patch) => {
          if (isCurrent() && isExtendedRemotePayload(patch)) p.applyOrDeferRef.current(patch);
        });
      },
      (err) => console.warn('[CloudSync] subscribeToUserDocument error:', err)
    );

    const unsubscribeLive = subscribeToCloudLiveSignals(
      uid,
      (signal) => {
        if (!isCurrent() || !signal) return;
        const rawSender =
          readOptString(signal, 'originDeviceId') ||
          signal.originClientId ||
          readOptString(signal, 'dismissedByDeviceId') ||
          signal.dismissedBy ||
          signal.clientId;
        if (rawSender && rawSender === p.clientIdRef.current) return;
        const sigOp = signal.opId || signal.sessionId;
        if (claimSyncOpId(p.seenSyncOpIdsRef.current, sigOp, 150)) return;

        if (signal.status === 'dismissed' || signal.type === 'alarm_dismiss') {
          const dismissedBy =
            readOptString(signal, 'dismissedByDeviceId') ||
            signal.dismissedBy ||
            signal.clientId;
          if (dismissedBy === p.clientIdRef.current) return;
          const dismissTs =
            readOptNumber(signal, 'dismissedAtMs') || signal.timestampMs || 0;
          const extraDismiss = signal.extra as { blockId?: string; action?: string; occurrenceKey?: string; extra?: { blockId?: string; occurrenceKey?: string } } | undefined;
          const dismissedOccKey = signal.occurrenceKey || extraDismiss?.occurrenceKey || extraDismiss?.extra?.occurrenceKey;
          // Keyed dismissals are idempotent (compared by occurrenceKey); only unkeyed ones need the time window.
          if (!dismissedOccKey && (!dismissTs || Math.abs(Date.now() - dismissTs) > 300_000)) return;
          const dismissOpId = signal.opId || `live_dism_${dismissTs}_${dismissedBy}`;
          if (!sigOp && claimSyncOpId(p.seenSyncOpIdsRef.current, dismissOpId)) return;
          const shouldDismissActive = shouldCloseActive(p.persistentAlertRef.current, {
            occurrenceKey: dismissedOccKey, alertId: signal.alertId, action: signal.action || extraDismiss?.action, timestampMs: dismissTs,
          });
          if (shouldDismissActive) closeActiveAlert(true);
          if (dismissedOccKey) addDismissedKeys([dismissedOccKey]);
          const blockId = signal.blockId || extraDismiss?.blockId || extraDismiss?.extra?.blockId;
          const action = signal.action || extraDismiss?.action;
          // With no open card, "block_completed" also covers an untick; completion syncs on its own.
          const doneDay = blockId && (dismissedOccKey || action !== 'block_completed') ? dismissedBlockDay(action, dismissedOccKey) : null;
          if (blockId && doneDay) {
            if (doneDay === todayStamp()) p.acknowledgedBlockIdsRef.current.add(blockId);
            p.setCompletedOverrides((prev) => ({ ...prev, [completedKey(doneDay, blockId)]: true }));
          }
          applyRemoteAlertConfirmation({
            action: signal.action || extraDismiss?.action,
            extra: signal.extra as Record<string, unknown> | undefined,
            fallbackOpId: dismissOpId,
            occurrenceKey: dismissedOccKey,
            alertId: signal.alertId,
            logWaterCup: (opts) => p.handleLogWaterCupRef.current(opts),
            toggleMedication: (medId, doseTime, opts) => p.handleToggleMedicationRef.current(medId, doseTime, opts),
          });
          if (shouldDismissActive) p.showToastRef.current('🔕 تم إيقاف التنبيه فورياً من جهازك الآخر ✓');
          return;
        }

        if (signal.status === 'ringing' || signal.type === 'alarm_trigger') {
          const origin =
            readOptString(signal, 'originDeviceId') ||
            signal.originClientId ||
            signal.clientId;
          if (origin === p.clientIdRef.current || signal.clientId === p.clientIdRef.current) return;
          const startTs =
            readOptNumber(signal, 'originTimestampMs') ||
            signal.startedAtMs ||
            signal.timestampMs ||
            0;
          if (!startTs || Math.abs(Date.now() - startTs) > 300_000) return;

          const opId = signal.opId || signal.sessionId;
          if (!sigOp && claimSyncOpId(p.seenSyncOpIdsRef.current, opId, 150)) return;

          const extra = ((signal.extra as { extra?: Record<string, unknown> })?.extra || signal.extra || {}) as Record<string, unknown>;
          const triggerExtra = {
            title: signal.title || (extra.title as string) || 'تنبيه إيقاع اليوم',
            body: signal.body || (extra.body as string) || '',
            kind: (signal.kind || (extra.kind as string) || 'general') as TaskSoundCategory,
            blockId: signal.blockId || (extra.blockId as string | undefined),
            ...extra,
            occurrenceKey: signal.occurrenceKey || (extra.occurrenceKey as string | undefined),
            soundFamily: readOptString(signal, 'soundFamily') || extra.soundFamily,
            muted: readOptBoolean(signal, 'muted') ?? extra.muted,
          };
          if (shouldSuppressRemoteHabitOnAndroid({ ...triggerExtra, action: signal.action })) return;
          p.handleIncomingRemoteSyncRef.current({
            scope: 'alarm_trigger',
            action: signal.action || 'ring',
            extra: triggerExtra,
            timestampMs: startTs,
            clientId: signal.clientId,
            opId,
          });
          return;
        }

        // Legacy sync/live non-alert signals (patch / workspace scopes) are retired: Spirc carries live state.
      },
      (err) => console.warn('[CloudLiveSync] subscribeToCloudLiveSignals error:', err)
    );

    return () => {
      unsubscribe();
      unsubscribeLive();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.firebaseUser?.uid, p.account]);

  useInitialCloudSettingsLoader(p);
}
