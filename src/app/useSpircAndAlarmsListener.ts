import { accountCacheId, type AccountHydrationRef } from './accountHydration';
import type { LogWaterCupOptions } from './useHydrationHandlers';
import { isExtendedRemotePayload } from './syncBoundaryGuards';
import { useEffect, useSyncExternalStore } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type { PhoneBatteryTelemetry, TaskSoundCategory } from '../types/dayrhythm';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { sanitizePhoneBattery } from '../firebase/fieldSanitizers';
import type { SyncedRhythmPayload } from '../firebase/typesAndDefaults';
import { cleanupExpiredActiveAlarms, subscribeToActiveAlarms } from '../services/cloudState/alarms';
import { stopContinuousAlert, stopSmartChargeCompleteAlert } from '../engines/audioEngine';
import { getSavedCloudApiUrl, subscribeBrokerUrl } from '../services/api/transport';
import {
  connectSpircCluster,
  loadFromNativeSqlite,
  parseEntityId,
  setActiveSpircHandle,
  SPIRC_ACTION,
  SPIRC_ENTITY,
  type SpircClusterHandle,
} from '../services/spircClient';
import { stopNativeAlerts } from '../utils/deviceHelpers';
import { alertRef } from './nativeCard';
import { addDismissedKeys, isOccurrenceDismissed } from './alarmOccurrenceGuard';
import { medDateOfSignal } from '../engines/rhythm/medDayContext';
import { shouldCloseActive, type ActiveAlertRef } from './alertMatch';

export interface UseSpircAndAlarmsListenerParams {
  firebaseUser: User | null;
  account: AccountHydrationRef;
  clientIdRef: React.MutableRefObject<string>;
  persistentAlertRef: React.RefObject<ActiveAlertRef | null>;
  spircClusterRef: React.MutableRefObject<SpircClusterHandle | null>;
  seenSyncOpIdsRef: React.MutableRefObject<Set<string>>;
  handledDismissedAlarmIdsRef: React.MutableRefObject<Set<string>>;
  isLoadingSettingsRef: React.MutableRefObject<boolean>;
  applyOrDeferRef: React.MutableRefObject<(remote: SyncedRhythmPayload) => void>;
  applyEntityDeltaRef: React.MutableRefObject<(entityId: string, payload: Record<string, unknown>, deleted: boolean, timestampMs?: number) => boolean>;
  handleLogWaterCupRef: React.MutableRefObject<(opts?: LogWaterCupOptions) => void>;
  handleToggleMedicationRef: React.MutableRefObject<(medId: string, doseTime?: string, opts?: { fromRemote?: boolean; dateIso?: string }) => void>;
  showToastRef: React.MutableRefObject<(msg: string) => void>;
  setPhoneBattery: React.Dispatch<React.SetStateAction<PhoneBatteryTelemetry | null>>;
  setSmartChargeAudioActive: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveAudioAlert: React.Dispatch<React.SetStateAction<{ id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null>>;
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>;
  setAlarmRinging: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useSpircAndAlarmsListener(p: UseSpircAndAlarmsListenerParams): void {
  const workerUrl = useSyncExternalStore(subscribeBrokerUrl, getSavedCloudApiUrl, getSavedCloudApiUrl);
  useEffect(() => {
    const session = p.account.current;
    if (!session || session.uid !== p.firebaseUser?.uid || !workerUrl) return;
    const { uid } = session;
    const cached = loadFromNativeSqlite().find((row) => row.entityId === accountCacheId(uid) && !row.deleted);
    if (cached && !session.ready && isExtendedRemotePayload(cached.payload)) {
      p.applyOrDeferRef.current(cached.payload);
    }

    let closed = false;
    const isCurrent = () => !closed && p.account.current === session && getSavedCloudApiUrl() === workerUrl;
    const handle = connectSpircCluster(workerUrl, uid, p.clientIdRef.current, (entityId, entityKind, payload, frame) => {
      if (!isCurrent()) return;
      // v2 entity frames (habit:/med:/water:/...): patch one entity, no full applyRemotePayload.
      if (parseEntityId(entityId)) {
        session.entity(entityId, frame.timestampMs, () =>
          isCurrent() && p.applyEntityDeltaRef.current(entityId, payload, frame.deleted, frame.timestampMs));
        return;
      }

      if (frame.action === SPIRC_ACTION.BATTERY_TELEMETRY || entityId === 'phone_battery') {
        const incoming = sanitizePhoneBattery(payload);
        if (incoming) {
          p.setPhoneBattery((prev) =>
            prev && incoming.updatedAtMs < prev.updatedAtMs ? prev : incoming
          );
        }
        return;
      }

      if (frame.action === SPIRC_ACTION.DISMISS_ALARM || entityId === 'alarm_dismiss') {
        const spOpId =
          (typeof payload.opId === 'string' && payload.opId) ||
          frame.opId ||
          `spirc_dism_${frame.timestampMs}_${frame.clientId}`;
        if (!p.seenSyncOpIdsRef.current.has(spOpId)) {
          p.seenSyncOpIdsRef.current.add(spOpId);
          if (p.seenSyncOpIdsRef.current.size > 200) p.seenSyncOpIdsRef.current.clear();
          const occurrenceKey = typeof payload.occurrenceKey === 'string' ? payload.occurrenceKey : undefined;
          const alertId = typeof payload.alertId === 'string' ? payload.alertId : undefined;
          const matches = shouldCloseActive(p.persistentAlertRef.current, {
            occurrenceKey,
            alertId,
            action: typeof payload.action === 'string' ? payload.action : undefined,
            timestampMs: frame.timestampMs,
            doseTime24: typeof payload.doseTime24 === 'string' ? payload.doseTime24 : undefined,
          });
          if (matches) {
            stopContinuousAlert();
            stopSmartChargeCompleteAlert();
            stopNativeAlerts(alertRef(p.persistentAlertRef.current));
            p.setSmartChargeAudioActive(false);
            p.setActiveAudioAlert(null);
            p.setPersistentAlert(null);
            p.setAlarmRinging(false);
          }
          if (occurrenceKey) {
            addDismissedKeys([occurrenceKey]);
          }
          const remoteAction = typeof payload.action === 'string' ? payload.action : '';
          if (remoteAction === 'water_confirmed') {
            const waterOpId = (typeof payload.waterOpId === 'string' && payload.waterOpId) || spOpId;
            const dateKey = typeof payload.hydrationDateKey === 'string' ? payload.hydrationDateKey : undefined;
            const slot = payload.slotIndex;
            const slotIndex = typeof slot === 'number' && Number.isInteger(slot) ? slot : undefined;
            p.handleLogWaterCupRef.current({ fromRemote: true, waterOpId, dateKey, slotIndex, alertKey: occurrenceKey || alertId });
          } else if (remoteAction === 'medication_confirmed' || remoteAction === 'med_confirmed') {
            const medId = (payload.medicationId as string) || (payload.medId as string);
            const doseTime = (payload.doseTime24 as string) || (payload.doseTime as string);
            if (medId && medId !== 'all' && medId !== 'medication') {
              p.handleToggleMedicationRef.current(medId, doseTime, { fromRemote: true, dateIso: medDateOfSignal(payload) });
            }
          }
          if (matches) p.showToastRef.current('🔕 تم إيقاف التنبيه فورياً من جهازك الآخر ✓');
        }
        return;
      }

      if (
        frame.action === SPIRC_ACTION.UPSERT &&
        (entityKind === SPIRC_ENTITY.ALARM || entityId === 'alarm_trigger')
      ) {
        const senderId = (typeof payload.clientId === 'string' && payload.clientId) || frame.clientId;
        if (senderId === p.clientIdRef.current) return;
        // A relayed alert without an occurrenceKey cannot be deduped: only explicit test rings pass.
        if (!payload.occurrenceKey && payload.action !== 'test_ring' && !payload.bypassSanctuary) return;
        if (typeof payload.occurrenceKey === 'string' && isOccurrenceDismissed(payload.occurrenceKey)) return;
        const startedMs = Number(payload.startedAtMs || frame.timestampMs || Date.now());
        if (Math.abs(Date.now() - startedMs) <= 300_000) {
          window.dispatchEvent(new CustomEvent('dayrhythm:cloud-alert-trigger', { detail: payload }));
        }
        return;
      }

      if (entityId === 'state_v3' || entityKind === SPIRC_ENTITY.STATE_V3) {
        const signals = {
          dismissedKeys: payload.dismissedKeys,
          lastDismissSignal: payload.lastDismissSignal,
          syncSignal: payload.syncSignal,
        };
        if (Object.values(signals).some((value) => value !== undefined) && isExtendedRemotePayload(signals)) {
          p.applyOrDeferRef.current(signals);
        }
        session.legacy(payload, frame.clientId, (patch) => {
          if (isExtendedRemotePayload(patch)) p.applyOrDeferRef.current(patch);
        }, isCurrent);
      }
    // A new cluster has no applied entity state. Resume from its in-memory cursor on reconnect.
    }, true);
    p.spircClusterRef.current = handle;
    setActiveSpircHandle(handle);
    return () => {
      closed = true;
      handle.close();
      setActiveSpircHandle(null);
      if (p.spircClusterRef.current === handle) p.spircClusterRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.firebaseUser?.uid, p.account, workerUrl]);

  useEffect(() => {
    const session = p.account.current;
    if (!session || session.uid !== p.firebaseUser?.uid) return;
    const { uid } = session;
    p.handledDismissedAlarmIdsRef.current.clear();

    void cleanupExpiredActiveAlarms(uid);

    const unsubscribe = subscribeToActiveAlarms(
      uid,
      (alarms) => {
        if (p.account.current !== session) return;
        const relevantDismissal = alarms.find((a) => {
          if (a.status !== 'dismissed') return false;
          if (a.dismissedByClientId === p.clientIdRef.current) return false;
          if (p.handledDismissedAlarmIdsRef.current.has(a.id)) return false;
          return true;
        });

        if (relevantDismissal) {
          p.handledDismissedAlarmIdsRef.current.add(relevantDismissal.id);
          const activeAlert = p.persistentAlertRef.current;
          const shouldDismissActive = Boolean(activeAlert && activeAlert.id === relevantDismissal.id);
          if (shouldDismissActive) {
            stopContinuousAlert();
            stopSmartChargeCompleteAlert();
            stopNativeAlerts(alertRef(p.persistentAlertRef.current));
            p.setSmartChargeAudioActive(false);
            p.setActiveAudioAlert(null);
            p.setPersistentAlert(null);
            p.setAlarmRinging(false);
          }
        }
      },
      (err) => {
        console.warn('[CloudSync] active_alarms listener error:', err);
      }
    );

    return () => {
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.firebaseUser?.uid, p.account]);
}
