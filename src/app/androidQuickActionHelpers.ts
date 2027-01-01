import { getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { parseDayTaskAlarmId } from '../engines/rhythm/dayTaskTimeline';
import { habitDatesFromAlert } from '../engines/rhythm/habitOccurrenceDate';
import { isDoseTakenOn, medDateFromAlert, medDoseKeys } from '../engines/rhythm/medDayContext';
import { NATIVE_FOCUS_ACTION_EVENT, parseNativeFocusAction } from '../engines/focus/focusNativeActions';
import { waterAlertOpId } from '../engines/hydration/hydrationDays';
import { confirmDateFor, pickDoseKey } from '../hooks/medications/doseMath';
import { loadSavedMedications } from '../hooks/medications/storage';
import { type WaveTwoQuickAction } from '../services/nativeBridgeTypes';
import { loadSavedCreativeActivities, loadSavedHabits } from '../utils/appHelpers/storage';
import { completedKey, storedCompleted } from '../utils/completedStore';
import { routeEarlyDoseConfirmation } from './quickActionAlarmPolicy';
import { deferItemToday, isDeferWaitingForCalendar, isTodayDeferReady } from './todayDefer';
import { applyUnifiedQuickActionWithStatus, isWaveTwoQuickAction } from './widgetActionApply';
import type { UseAndroidQuickActionsEffectParams } from './useAndroidQuickActionsEffect';

export interface QuickAction {
  kind?: string; action?: string; sessionId?: string;
  actionId?: string; alarmId?: string; occurrenceKey?: string; habitId?: string; medicationId?: string;
  doseTime24?: string; waterOpId?: string; hydrationDateKey?: string; timestampMs?: number; zoneKnown?: boolean;
  dayTaskId?: string; taskId?: string; taskListId?: string; blockId?: string;
  /** On a snooze the user tapped: minutes, as text. */
  deferMinutes?: string;
}

export const QUICK_ACTION_RECEIPT_KEY = 'dr.nativeQuickActionReceipts';

export function readQuickActionReceipts(): string[] {
  let data: unknown;
  // A corrupt list must not fail every later Done tap: an action applied twice is checked against saved state.
  try { data = JSON.parse(localStorage.getItem(QUICK_ACTION_RECEIPT_KEY) ?? '[]'); } catch { return []; }
  return Array.isArray(data) ? data.filter((id): id is string => typeof id === 'string') : [];
}

export function isQuickAction(x: unknown): x is QuickAction {
  if (isWaveTwoQuickAction(x)) return true;
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  if (typeof o.kind !== 'string' && typeof o.action !== 'string') return false;
  return Object.entries(o).every(([k, v]) => k === 'timestampMs' ? Number.isFinite(v)
    : k === 'zoneKnown' ? typeof v === 'boolean' : typeof v === 'string');
}

export async function persistQuickAction(
  item: QuickAction | WaveTwoQuickAction,
  p: UseAndroidQuickActionsEffectParams
): Promise<boolean> {
  if (item.kind === 'snooze_dismiss') {
    // SnoozeStore already scheduled the re-ring. Moving the item replaces it with the alarm at the new slot.
    if (!item.deferMinutes) return true;
    const minutes = Number(item.deferMinutes);
    if (!isTodayDeferReady() || isDeferWaitingForCalendar(item, (item.timestampMs ?? 0) + minutes * 60_000)) return false;
    deferItemToday(item, minutes, item.timestampMs);
    return true;
  }
  if (isWaveTwoQuickAction(item)) {
    const todayIso = getDateIsoInTimeZone(p.activeTimeZone, new Date(item.timestampMs));
    const status = applyUnifiedQuickActionWithStatus(item, {
      upsertTask: p.onUpsertDayTask, todayIso,
      logWaterCup: (opts) => p.handleLogWaterCup(opts),
      confirmMedication: ({ medicationId, doseTime24, occurrenceKey, undo, tappedAtMs }) => {
        const targetId = medicationId || p.nextMedicationQuick?.id;
        if (!targetId) return false;
        p.handleToggleMedication(targetId, doseTime24 || p.nextMedicationQuick?.doseTime24, { ensureTaken: !undo, dateIso: medDateFromAlert({ occurrenceKey }) ?? todayIso, atMs: tappedAtMs });
        return true;
      },
      requireEarlyDoseConfirm: (detail) => routeEarlyDoseConfirmation(detail, p.showToast, p.activeTimeZone),
      toggleFocus: ({ sessionId }) => { window.dispatchEvent(new CustomEvent(NATIVE_FOCUS_ACTION_EVENT, { detail: { action: 'focus_toggle', actionId: item.actionId, sessionId: sessionId ?? '', timestampMs: item.timestampMs } })); return true; },
      toggleQuiet: p.onToggleQuiet ?? ((opts) => { window.dispatchEvent(new CustomEvent('dayrhythm:quiet-toggle', { detail: opts })); return true; }),
    });
    return status !== 'deferred';
  }
  const focusAction = parseNativeFocusAction(item);
  if (focusAction) { window.dispatchEvent(new CustomEvent(NATIVE_FOCUS_ACTION_EVENT, { detail: focusAction })); return true; }
  const at = new Date(item.timestampMs ?? Date.now());
  const date = getDateIsoInTimeZone(p.activeTimeZone, at);
  const habit = item.habitId || (item.blockId?.startsWith('habit_') ? item.blockId.slice(6) : '');
  const dayTask = item.dayTaskId || parseDayTaskAlarmId(item.alarmId) || item.taskId;
  let saved: () => boolean; let apply: () => void;
  if (habit) {
    const dates = habitDatesFromAlert(habit, item);
    const day = dates?.creditIso ?? date;
    saved = () => loadSavedHabits().some((h) => h.id === habit && h.completedDates.includes(day));
    apply = () => window.dispatchEvent(new CustomEvent('dayrhythm:habit-complete-today', { detail: { habitId: habit, atMs: at.getTime(), ...dates } }));
  } else if (item.kind === 'water') {
    const alertKey = item.occurrenceKey || item.alarmId;
    const dateKey = item.zoneKnown || !item.timestampMs ? item.hydrationDateKey ?? date : date;
    const waterOpId = waterAlertOpId(alertKey) || item.waterOpId || item.actionId;
    const logged = p.handleLogWaterCup({ waterOpId, dateKey, requirePersistence: true, alertKey }) === true;
    if (logged) return true;
    // Fallback to activeTimeZone date if native zone differed from current history dateKey.
    if (dateKey !== date) {
      return p.handleLogWaterCup({ waterOpId, dateKey: date, requirePersistence: true, alertKey }) === true;
    }
    return false;
  } else if (item.kind === 'medication' && item.medicationId) {
    const id = item.medicationId;
    const med = loadSavedMedications().find((m) => m.id === id);
    if (!med) return false;
    const minute = getNowMinutesInTimeZone(p.activeTimeZone, at);
    const day = medDateFromAlert(item) ?? confirmDateFor(med, item.doseTime24, date, minute);
    const keys = medDoseKeys(med);
    // A retry of an unnamed multi-dose action must confirm the dose chosen on its first attempt.
    const choice = item.actionId && !item.doseTime24 && keys.length > 1 ? 'dr.quickDose.' + item.actionId : '';
    const dose = keys.length === 1 ? keys[0] : item.doseTime24 || (choice && localStorage.getItem(choice))
      || pickDoseKey(med, day, minute, []);
    if (choice && dose) localStorage.setItem(choice, dose);
    saved = () => loadSavedMedications().some((m) => m.id === id && isDoseTakenOn(m, day, dose ?? undefined));
    apply = () => p.handleToggleMedication(id, dose || undefined, { ensureTaken: true, dateIso: day, atMs: at.getTime() });
  } else if (dayTask) {
    saved = () => {
      const rows: unknown = JSON.parse(localStorage.getItem('dr.dayTasks.v1') ?? '[]');
      return Array.isArray(rows) && rows.some((t) => t?.id === dayTask && t.completed === true);
    };
    apply = () => p.onCompleteDayTask?.(dayTask);
  } else if (item.blockId) {
    const id = item.blockId;
    const today = getDateIsoInTimeZone(p.activeTimeZone);
    saved = () => id.startsWith('creative_')
      ? loadSavedCreativeActivities().some((a) => a.id === id.slice(9) && a.loggedDates.includes(today))
      : storedCompleted()[completedKey(today, id)] === true;
    apply = () => p.onCompleteBlock?.(id);
  } else return true;
  if (!saved()) {
    apply();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return saved();
}
