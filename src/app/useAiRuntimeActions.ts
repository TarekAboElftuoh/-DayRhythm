import { useMemo, useRef } from 'react';
import { executeAlarmActions } from '../ai/actions/alarm';
import { executeFocusActions } from '../ai/actions/focus';
import { executeHydrationActions } from '../ai/actions/hydration';
import { executeRitualActions } from '../ai/actions/ritual';
import { executeShieldActions } from '../ai/actions/shield';
import { computeEarliestSafeDoseAtMs, isDoseBeforeEarliestSafe } from '../engines/rhythm/medicationSafety';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { readScreenShieldPrefs, writeScreenShieldPrefs } from '../engines/screenShieldEngine';
import { trueNowMs } from '../engines/trueClock';
import type { AiRuntimeActions, AiRuntimeState } from '../types/rhythm/aiActions';
import { queuedAlerts, removeQueuedAlerts } from './alertQueue';
import { completeAlertItem, DAYTASK_COMPLETE_EVENT, HABIT_COMPLETE_EVENT, type CompleteAlertDeps } from './completeAlertItem';
import { alertRef } from './nativeCard';
import { getPomodoroTickRemaining } from './pomodoroTickStore';
import { routeEarlyDoseConfirmation } from './quickActionAlarmPolicy';
import type { AppControllerModel } from './useAppController';

export type AiRuntimeSource = Pick<AppControllerModel,
  'activeTimeZone' | 'hydrationHistoryRef' | 'handleLogWaterCup' | 'handleToggleWaterSlot' | 'focusController' | 'pomodoro'
  | 'activeSanctuary' | 'persistentAlert' | 'handleAcknowledgeAudioAlert' | 'handleSnoozeAlert' | 'handleStopSmartChargeAlert'
  | 'handleToggleMedication' | 'handleToggleComplete' | 'medications' | 'showToast' | 'periodicRituals'
  | 'handleCompletePeriodicRitual' | 'handlePostponePeriodicRitual' | 'deviceSettings'>;

function completeDeps(a: AiRuntimeSource): CompleteAlertDeps {
  return {
    logWater: (alertKey) => { a.handleLogWaterCup({ alertKey }); },
    confirmMedication: (id, doseTime24, dateIso) => a.handleToggleMedication(id, doseTime24, { ensureTaken: true, dateIso }),
    completeHabit: (habitId) => { window.dispatchEvent(new CustomEvent(HABIT_COMPLETE_EVENT, { detail: { habitId } })); },
    completeDayTask: (dayTaskId) => { window.dispatchEvent(new CustomEvent(DAYTASK_COMPLETE_EVENT, { detail: { dayTaskId } })); },
    completeBlock: (blockId) => a.handleToggleComplete(blockId, true),
  };
}

/** `source` is read at execution time: a confirm awaits other writes first. */
export function createAiRuntimeActions(source: () => AiRuntimeSource): Required<AiRuntimeActions> {
  return {
    hydrationActions: (items) => executeHydrationActions(items, {
      history: () => source().hydrationHistoryRef.current,
      todayIso: () => getDateIsoInTimeZone(source().activeTimeZone),
      logCup: (options) => source().handleLogWaterCup(options),
      toggleSlot: (index) => source().handleToggleWaterSlot(index),
      newOpId: () => `w_ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    }),
    focusActions: (items) => executeFocusActions(items, {
      controller: () => source().focusController,
      pomodoro: () => source().pomodoro,
      sanctuary: () => source().activeSanctuary,
    }),
    alarmActions: (items) => executeAlarmActions(items, {
      current: () => source().persistentAlert,
      queued: queuedAlerts,
      removeQueued: (id) => removeQueuedAlerts((item) => item.id === id),
      acknowledge: (options) => source().handleAcknowledgeAudioAlert(options),
      snooze: (alert, minutes) => source().handleSnoozeAlert(alert, minutes),
      complete: (alert) => completeAlertItem(alert, completeDeps(source())),
      stopChargeAlert: () => source().handleStopSmartChargeAlert(),
      dismissMedication: (alert) => {
        window.dispatchEvent(new CustomEvent('dayrhythm:alert-dismissed', {
          detail: { alertId: alert.id, occurrenceKey: alert.occurrenceKey },
        }));
      },
      blockEarlyDose: (alert) => {
        const a = source();
        const med = a.medications.find((m) => m.id === alert.medicationId);
        const safeAt = (med ? computeEarliestSafeDoseAtMs({ med }) : undefined) ?? alert.earliestSafeDoseAtMs;
        const now = Date.now();
        if (safeAt === undefined || !isDoseBeforeEarliestSafe(now, safeAt)) return false;
        routeEarlyDoseConfirmation({
          actionId: `ai_${alertRef(alert)}`, medicationId: alert.medicationId ?? '', doseTime24: alert.medicationDoseTime24,
          occurrenceKey: alert.occurrenceKey, tappedAtMs: now, earliestSafeDoseAtMs: safeAt, source: 'shortcut',
        }, a.showToast, a.activeTimeZone);
        return true;
      },
    }),
    shieldActions: (items) => executeShieldActions(items, {
      read: readScreenShieldPrefs, write: writeScreenShieldPrefs, nowMs: trueNowMs,
    }),
    ritualActions: (items) => executeRitualActions(items, {
      rituals: () => source().periodicRituals,
      complete: (id) => source().handleCompletePeriodicRitual(id),
      postpone: (id, days) => source().handlePostponePeriodicRitual(id, days),
    }),
  };
}

export function buildAiRuntimeState(a: AiRuntimeSource): AiRuntimeState {
  const { persistentAlert: alert, pomodoro } = a;
  const shield = readScreenShieldPrefs();
  return {
    activeAlert: alert ? { occurrenceKey: alertRef(alert), title: alert.title } : undefined,
    pomodoro: pomodoro.isRunning
      ? { ...pomodoro, remainingSeconds: getPomodoroTickRemaining(pomodoro.remainingSeconds) }
      : pomodoro,
    shield: { enabled: shield.enabled, snoozeUntilEpochMs: shield.snoozeUntilEpochMs },
    rituals: a.periodicRituals,
    alertSliderEnabled: a.deviceSettings?.alertSliderEnabled !== false,
    focusBlocks: a.focusController?.blocks.map((b) => ({ blockId: b.blockId, title: b.title, durationMin: b.durationMin })),
  };
}

export function useAiRuntimeActions(a: AiRuntimeSource) {
  const latest = useRef(a);
  latest.current = a;
  const runtimeActions = useMemo(() => createAiRuntimeActions(() => latest.current), []);
  return { runtimeActions, runtime: buildAiRuntimeState(a) };
}
