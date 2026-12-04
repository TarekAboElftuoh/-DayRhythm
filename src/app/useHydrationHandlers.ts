import { useCallback } from 'react';
import type React from 'react';
import type { HydrationDayLog, LifeProfile, TaskSoundCategory } from '../types/dayrhythm';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { OnePlusDeviceSettings } from '../firebase/typesAndDefaults';
import type { EmitCrossDeviceSync, TasksVaultPayload } from '../types/appTypes';
import { stopContinuousAlert } from '../engines/audioEngine';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { rollOverHydrationHistoryIfNeeded } from '../utils/appHelpers/hydration';
import { STORAGE_KEY } from '../utils/appHelpers/storage';
import { stopNativeAlerts } from '../utils/deviceHelpers';
import { sendEntity } from '../services/spircClient';
import { isActiveWaterAlert, type ActiveAlertRef } from './alertMatch';
import { addCupToDay, dayCupIds, sameHydrationDay, toggleCupInDay } from '../engines/hydration/hydrationDays';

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
  handleLogWaterCupRef: React.MutableRefObject<(opts?: { fromRemote?: boolean; waterOpId?: string; dateKey?: string }) => void>;
  setHydrationHistory: React.Dispatch<React.SetStateAction<HydrationDayLog[]>>;
  setActiveAudioAlert: React.Dispatch<React.SetStateAction<{ id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null>>;
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>;
  setAlarmRinging: React.Dispatch<React.SetStateAction<boolean>>;
  pushToTasksVaultImmediately: (patch?: Partial<TasksVaultPayload>) => Promise<void>;
  pushFullCloudBackupImmediately: () => Promise<boolean>;
  emitCrossDeviceSync: EmitCrossDeviceSync;
}

export function useHydrationHandlers(p: UseHydrationHandlersParams) {
  const updateTodayHydration = useCallback(
    (
      updater: (today: HydrationDayLog) => HydrationDayLog,
      dismissSignal?: { scope: 'alarm_dismiss'; action: string },
      deferDriveBackup = false
    ) => {
      const prev = p.hydrationHistoryRef.current;
      if (prev.length === 0) return;

      const rolled = rollOverHydrationHistoryIfNeeded(prev, p.targetCups, p.activeTimeZone);
      const currentToday = rolled[rolled.length - 1];
      const updatedRaw = updater(currentToday);
      if (rolled === prev && sameHydrationDay(updatedRaw, currentToday)) return;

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
      next[next.length - 1] = updated;

      p.hydrationHistoryRef.current = next;
      p.setHydrationHistory(next);

      const nextWeekly = next.map((d) => d.cupsLogged);
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...parsed, hydrationHistory: next, deviceSettings: p.deviceSettings, lifeProfile: p.lifeProfile }));
      } catch { /* ignore */ }

      p.lastServerFieldsRef.current = {
        ...p.lastServerFieldsRef.current,
        hydrationDateKey: JSON.stringify(todayIso),
        cupsLogged: JSON.stringify(updated.cupsLogged),
        targetCups: JSON.stringify(updated.targetCups),
        hydrationWeeklyCounts: JSON.stringify(nextWeekly),
        hydrationSlotOpIds: JSON.stringify(updated.slotOpIds ?? []),
        hydrationRemovedOpIds: JSON.stringify(updated.removedOpIds ?? []),
        hydrationUpdatedAtMs: JSON.stringify(updated.hydrationUpdatedAtMs ?? nowMs),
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
        hydrationDateKey: todayIso,
        cupsLogged: updated.cupsLogged,
        targetCups: updated.targetCups,
        hydrationWeeklyCounts: nextWeekly,
        hydrationSlotOpIds: updated.slotOpIds ?? [],
        hydrationRemovedOpIds: updated.removedOpIds ?? [],
        hydrationUpdatedAtMs: updated.hydrationUpdatedAtMs ?? nowMs,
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
      if (!deferDriveBackup) void p.pushFullCloudBackupImmediately();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.activeTimeZone, p.targetCups, p.deviceSettings, p.lifeProfile, p.pushToTasksVaultImmediately, p.pushFullCloudBackupImmediately]
  );

  /** Logging a cup closes only a water card; any other card on screen stays. */
  const closeWaterAlert = () => {
    if (!isActiveWaterAlert(p.persistentAlertRef.current)) return;
    stopContinuousAlert();
    stopNativeAlerts();
    p.setActiveAudioAlert(null);
    p.setPersistentAlert(null);
    p.setAlarmRinging(false);
  };

  /** Today's key; stays on the newest entry if the clock date moved back. */
  const waterDayKey = () => {
    const todayIso = getDateIsoInTimeZone(p.activeTimeZone);
    const history = p.hydrationHistoryRef.current;
    const lastKey = history[history.length - 1]?.dateKey ?? '';
    return lastKey > todayIso ? lastKey : todayIso;
  };

  const handleLogWaterCup = useCallback(
    (options?: { fromRemote?: boolean; waterOpId?: string; dateKey?: string; deferDriveBackup?: boolean }) => {
      closeWaterAlert();

      const todayIso = waterDayKey();
      if (options?.dateKey && options.dateKey !== todayIso) return;

      const opId =
        options?.waterOpId ||
        `w_${Date.now().toString(36)}_${p.clientIdRef.current.slice(-4)}_${Math.random().toString(36).slice(2, 5)}`;

      if (!options?.fromRemote) {
        p.emitCrossDeviceSync('alarm_dismiss', 'water_confirmed', undefined, {
          alertId: 'water',
          waterOpId: opId,
          hydrationDateKey: todayIso,
        });
      }

      updateTodayHydration(
        (today) => addCupToDay(today, opId),
        options?.fromRemote ? undefined : { scope: 'alarm_dismiss', action: 'water_confirmed' },
        options?.deferDriveBackup
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.activeTimeZone, updateTodayHydration, p.emitCrossDeviceSync]
  );
  p.handleLogWaterCupRef.current = handleLogWaterCup;

  const handleToggleWaterSlot = (index: number) => {
    const todayIso = waterDayKey();
    const currentToday = p.hydrationHistoryRef.current[p.hydrationHistoryRef.current.length - 1];
    const becomingActive = currentToday ? !currentToday.slots[index] : true;
    const newOpId = `w_${Date.now().toString(36)}_${p.clientIdRef.current.slice(-4)}_${index}`;

    if (becomingActive) {
      closeWaterAlert();
      p.emitCrossDeviceSync('alarm_dismiss', 'water_confirmed', undefined, {
        alertId: 'water',
        waterOpId: newOpId,
        hydrationDateKey: todayIso,
      });
    }

    updateTodayHydration(
      (today) => toggleCupInDay(today, index, newOpId),
      becomingActive ? { scope: 'alarm_dismiss', action: 'water_confirmed' } : undefined
    );
  };

  return { updateTodayHydration, handleLogWaterCup, handleToggleWaterSlot };
}
