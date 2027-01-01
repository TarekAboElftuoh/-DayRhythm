import { useCallback } from 'react';
import type React from 'react';
import type { HydrationDayLog, LifeProfile, TaskSoundCategory } from '../types/dayrhythm';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { OnePlusDeviceSettings } from '../firebase/typesAndDefaults';
import type { EmitCrossDeviceSync, TasksVaultPayload } from '../types/appTypes';
import { stopContinuousAlert } from '../engines/audioEngine';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { trueNowMs } from '../engines/trueClock';
import { rollOverHydrationHistoryIfNeeded } from '../utils/appHelpers/hydration';
import { STORAGE_KEY } from '../utils/appHelpers/storage';
import { stopNativeAlerts } from '../utils/deviceHelpers';
import { sendEntity } from '../services/spircClient';
import { alertRef } from './nativeCard';
import { isActiveWaterAlert, type ActiveAlertRef } from './alertMatch';
import { addCupToDay, dayCupIds, sameHydrationDay, toggleCupInDay, waterAlertOpId, waterSlotFromKey } from '../engines/hydration/hydrationDays';
import type { FullDayRhythmCloudBackup } from '../services/googleDriveStorage';

export interface LogWaterCupOptions {
  fromRemote?: boolean;
  waterOpId?: string;
  dateKey?: string;
  slotIndex?: number;
  alertKey?: string;
  deferDriveBackup?: boolean;
  requirePersistence?: boolean;
}

export interface UseHydrationHandlersParams {
  activeTimeZone: string;
  targetCups: number;
  deviceSettings: OnePlusDeviceSettings;
  lifeProfile: LifeProfile;
  hydrationHistoryRef: React.MutableRefObject<HydrationDayLog[]>;
  localWriteLockUntilRef: React.MutableRefObject<number>;
  lastServerFieldsRef: React.MutableRefObject<Record<string, string>>;
  clientIdRef: React.MutableRefObject<string>;
  persistentAlertRef: React.RefObject<ActiveAlertRef | null>;
  handleLogWaterCupRef: React.MutableRefObject<(opts?: LogWaterCupOptions) => void>;
  setHydrationHistory: React.Dispatch<React.SetStateAction<HydrationDayLog[]>>;
  setActiveAudioAlert: React.Dispatch<React.SetStateAction<{ id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null>>;
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>;
  setAlarmRinging: React.Dispatch<React.SetStateAction<boolean>>;
  pushToTasksVaultImmediately: (patch?: Partial<TasksVaultPayload>) => Promise<void>;
  pushFullCloudBackupImmediately: (customToken?: string, overrides?: Partial<FullDayRhythmCloudBackup>) => Promise<boolean>;
  emitCrossDeviceSync: EmitCrossDeviceSync;
}

export function useHydrationHandlers(p: UseHydrationHandlersParams) {
  const updateTodayHydration = useCallback(
    (
      updater: (today: HydrationDayLog) => HydrationDayLog,
      dismissSignal?: { scope: 'alarm_dismiss'; action: string },
      deferDriveBackup = false,
      dateKey?: string,
      requirePersistence = false
    ) => {
      const prev = p.hydrationHistoryRef.current;
      if (prev.length === 0) return false;

      const rolled = rollOverHydrationHistoryIfNeeded(prev, p.targetCups, p.activeTimeZone);
      let index = dateKey ? rolled.findIndex((d) => d.dateKey === dateKey) : rolled.length - 1;
      if (index < 0 && dateKey && dateKey === getDateIsoInTimeZone(p.activeTimeZone)) {
        index = rolled.length - 1;
      }
      if (index < 0) return false;
      const currentToday = rolled[index];
      const updatedRaw = updater(currentToday);
      const unchanged = rolled === prev && sameHydrationDay(updatedRaw, currentToday);
      if (unchanged && !requirePersistence) return false;

      // The entry keeps its own date: after travelling back it can be ahead of the clock.
      const todayIso = currentToday.dateKey;
      const nowMs = Date.now();
      const updated: HydrationDayLog = {
        ...updatedRaw,
        dateKey: todayIso,
        cupsLogged: updatedRaw.slots.filter(Boolean).length,
        slotOpIds: dayCupIds(updatedRaw),
        removedOpIds: (updatedRaw.removedOpIds || []).slice(-80),
        hydrationUpdatedAtMs: nowMs,
      };
      const next = [...rolled];
      next[index] = unchanged ? currentToday : updated;

      const nextWeekly = next.map((d) => d.cupsLogged);
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...parsed, hydrationHistory: next, deviceSettings: p.deviceSettings, lifeProfile: p.lifeProfile }));
      } catch { if (requirePersistence) return false; }
      if (unchanged) return true;
      p.hydrationHistoryRef.current = next;
      p.setHydrationHistory(next);
      const latestDay = next[next.length - 1];

      p.lastServerFieldsRef.current = {
        ...p.lastServerFieldsRef.current,
        hydrationDateKey: JSON.stringify(latestDay.dateKey),
        cupsLogged: JSON.stringify(latestDay.cupsLogged),
        targetCups: JSON.stringify(latestDay.targetCups),
        hydrationWeeklyCounts: JSON.stringify(nextWeekly),
        hydrationSlotOpIds: JSON.stringify(latestDay.slotOpIds ?? []),
        hydrationRemovedOpIds: JSON.stringify(latestDay.removedOpIds ?? []),
        hydrationUpdatedAtMs: JSON.stringify(latestDay.hydrationUpdatedAtMs ?? nowMs),
      };

      sendEntity('water', todayIso, {
        dateKey: todayIso,
        cupsLogged: updated.cupsLogged,
        targetCups: updated.targetCups,
        slotOpIds: updated.slotOpIds ?? [],
        removedOpIds: updated.removedOpIds ?? [],
        hydrationUpdatedAtMs: updated.hydrationUpdatedAtMs ?? nowMs,
      });
      void p.pushToTasksVaultImmediately({
        hydrationDateKey: latestDay.dateKey,
        cupsLogged: latestDay.cupsLogged,
        targetCups: latestDay.targetCups,
        hydrationWeeklyCounts: nextWeekly,
        hydrationSlotOpIds: latestDay.slotOpIds ?? [],
        hydrationRemovedOpIds: latestDay.removedOpIds ?? [],
        hydrationUpdatedAtMs: latestDay.hydrationUpdatedAtMs ?? nowMs,
        ...(dismissSignal
          ? {
              lastDismissSignal: {
                timestampMs: nowMs,
                scope: dismissSignal.scope,
                action: dismissSignal.action,
                clientId: p.clientIdRef.current,
              },
            }
          : {}),
      });
      // At app launch Drive isn't read yet, so uploading now could overwrite a newer backup; autosave covers it.
      if (!deferDriveBackup) void p.pushFullCloudBackupImmediately(undefined, { hydrationHistory: next });
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.activeTimeZone, p.targetCups, p.deviceSettings, p.lifeProfile, p.pushToTasksVaultImmediately, p.pushFullCloudBackupImmediately]
  );

  /** Logging a cup closes only a water card; any other card on screen stays. */
  const closeWaterAlert = () => {
    if (!isActiveWaterAlert(p.persistentAlertRef.current)) return;
    stopContinuousAlert();
    stopNativeAlerts(alertRef(p.persistentAlertRef.current));
    p.setActiveAudioAlert(null);
    p.setPersistentAlert(null);
    p.setAlarmRinging(false);
  };

  /** The list as of now: a tap after midnight can arrive before the history has rolled. */
  const currentDays = () => rollOverHydrationHistoryIfNeeded(p.hydrationHistoryRef.current, p.targetCups, p.activeTimeZone);

  /** Today's key; stays on the newest entry if the clock date moved back. */
  const waterDayKey = () => {
    const todayIso = getDateIsoInTimeZone(p.activeTimeZone, new Date(trueNowMs()));
    const history = p.hydrationHistoryRef.current;
    const lastKey = history[history.length - 1]?.dateKey ?? '';
    return lastKey > todayIso ? lastKey : todayIso;
  };

  const handleLogWaterCup = useCallback(
    (options?: LogWaterCupOptions) => {
      const alertDate = options?.alertKey?.match(/_(\d{4}-\d{2}-\d{2})_/)?.[1];
      const todayIso = options?.dateKey ?? alertDate ?? waterDayKey();
      const slotIndex = options?.slotIndex ?? waterSlotFromKey(options?.alertKey);
      const alertOpId = waterAlertOpId(options?.alertKey);

      const opId =
        options?.waterOpId ||
        alertOpId ||
        `w_${Date.now().toString(36)}_${p.clientIdRef.current.slice(-4)}_${Math.random().toString(36).slice(2, 5)}`;

      const known = p.hydrationHistoryRef.current.some((day) =>
        day.slotOpIds?.includes(opId) || day.removedOpIds?.includes(opId)
        || (alertOpId !== undefined && (day.slotOpIds?.includes(alertOpId) || day.removedOpIds?.includes(alertOpId))));
      const days = currentDays();
      const targetDay = days.find((d) => d.dateKey === todayIso) ?? (!options?.dateKey ? days[days.length - 1] : undefined);
      // Keyed water alert "تم" targets one specific cup slot: never spill over into another empty cup if already filled.
      const alertSlotAlreadyFilled = Boolean(
        options?.alertKey && slotIndex !== undefined && targetDay?.slots[slotIndex] === true
      );
      const alreadyFulfilled = known || alertSlotAlreadyFilled;
      const persisted = updateTodayHydration(
        (day) => alreadyFulfilled ? day : addCupToDay(day, opId, slotIndex, p.lifeProfile.cupSizeMl),
        options?.fromRemote ? undefined : { scope: 'alarm_dismiss', action: 'water_confirmed' },
        options?.deferDriveBackup,
        targetDay ? targetDay.dateKey : todayIso,
        options?.requirePersistence
      );
      if (!alreadyFulfilled && todayIso === waterDayKey()) closeWaterAlert();
      else if (alertSlotAlreadyFilled && todayIso === waterDayKey()) closeWaterAlert();
      if (persisted && !alreadyFulfilled && !options?.fromRemote) {
        // Send the slot the cup really landed in, so a fresh value always overwrites a stale one.
        const savedDay = p.hydrationHistoryRef.current.find((d) => d.dateKey === (targetDay ? targetDay.dateKey : todayIso));
        const placed = savedDay?.slotOpIds?.indexOf(opId) ?? -1;
        const sentSlot = placed >= 0 ? placed : slotIndex;
        p.emitCrossDeviceSync('alarm_dismiss', 'water_confirmed', undefined, {
          alertId: 'water', waterOpId: opId, hydrationDateKey: todayIso,
          ...(options?.alertKey ? { occurrenceKey: options.alertKey } : {}),
          ...(sentSlot !== undefined ? { slotIndex: sentSlot } : {}),
        });
      }
      if (persisted && alertSlotAlreadyFilled) return true;
      return persisted && p.hydrationHistoryRef.current.some((day) =>
        day.slotOpIds?.includes(opId) || day.removedOpIds?.includes(opId)
        || (alertOpId !== undefined && (day.slotOpIds?.includes(alertOpId) || day.removedOpIds?.includes(alertOpId))));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.activeTimeZone, updateTodayHydration, p.emitCrossDeviceSync]
  );
  p.handleLogWaterCupRef.current = handleLogWaterCup;

  const handleToggleWaterSlot = (index: number) => {
    const todayIso = waterDayKey();
    const currentToday = currentDays().at(-1);
    const becomingActive = currentToday ? !currentToday.slots[index] : true;
    const newOpId = `w_${Date.now().toString(36)}_${p.clientIdRef.current.slice(-4)}_${index}`;

    if (becomingActive) {
      closeWaterAlert();
      p.emitCrossDeviceSync('alarm_dismiss', 'water_confirmed', undefined, {
        alertId: 'water',
        waterOpId: newOpId,
        hydrationDateKey: todayIso,
        slotIndex: index,
      });
    }

    updateTodayHydration(
      (today) => toggleCupInDay(today, index, newOpId, p.lifeProfile.cupSizeMl),
      becomingActive ? { scope: 'alarm_dismiss', action: 'water_confirmed' } : undefined
    );
  };

  return { updateTodayHydration, handleLogWaterCup, handleToggleWaterSlot };
}
