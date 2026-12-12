import { useEffect, useRef } from 'react';
import type { LogWaterCupOptions } from './useHydrationHandlers';
import type React from 'react';
import type { User } from 'firebase/auth';
import type { DayTask, SoundRepeatMap, TaskSoundCategory } from '../types/dayrhythm';
import { applyUnifiedQuickActionWithStatus, isWaveTwoQuickAction } from './widgetActionApply';
import { routeEarlyDoseConfirmation, shouldDismissAlarmForQuickAction } from './quickActionAlarmPolicy';
import { nativeRingPrefs } from './alertAudioPolicy';
import { DEFAULT_VIBRATE_SOUND_FAMILIES, getAndroidBridge, setVibrateSoundFamilies, type AlarmFamily, type WaveTwoQuickAction } from '../services/nativeBridgeTypes';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { EmitCrossDeviceSync } from '../types/appTypes';
import { auth } from '../firebase/core';
import { dismissActiveAlarmInCloud } from '../services/cloudState/alarms';
import { stopContinuousAlert, stopSmartChargeCompleteAlert } from '../engines/audioEngine';
import { formatNow12hInTimeZone, getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { isDoseTakenOn, medDateFromAlert, medDoseKeys } from '../engines/rhythm/medDayContext';
import { isSoundFamily } from '../engines/audio/soundRegistry';
import { ACTIVE_UID_STORAGE_KEY, loadSavedHabits, loadSavedCreativeActivities } from '../utils/appHelpers/storage';
import { parseDayTaskAlarmId } from '../engines/rhythm/dayTaskTimeline';
import { commitAlertDone } from './commitAlertDone';
import { buildCloudAlertTrigger, type CloudAlertDetail } from './cloudAlertTrigger';
import { dismissDecision, shouldCloseActive, type ActiveAlertRef } from './alertMatch';
import { DAYTASK_COMPLETE_EVENT } from './completeAlertItem';
import { confirmDateFor, pickDoseKey } from '../hooks/medications/doseMath';
import { loadSavedMedications } from '../hooks/medications/storage';
import { storedCompleted, completedKey } from '../utils/completedStore';
import { NATIVE_FOCUS_ACTION_EVENT, parseNativeFocusAction } from '../engines/focus/focusNativeActions';
interface QuickAction {
  kind?: string; action?: string; sessionId?: string;
  actionId?: string; alarmId?: string; occurrenceKey?: string; habitId?: string; medicationId?: string;
  doseTime24?: string; waterOpId?: string; hydrationDateKey?: string; timestampMs?: number; zoneKnown?: boolean;
  dayTaskId?: string; taskId?: string; taskListId?: string; blockId?: string;
}
declare global { interface Window { DayRhythmQuickActions?: { postMessage: (data: string) => void } } }
const receiptKey = 'dr.nativeQuickActionReceipts';
function readReceipts(): string[] {
  const data: unknown = JSON.parse(localStorage.getItem(receiptKey) ?? '[]');
  return Array.isArray(data) ? data.filter((id): id is string => typeof id === 'string') : [];
}
function isQuickAction(x: unknown): x is QuickAction {
  if (isWaveTwoQuickAction(x)) return true;
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  if (typeof o.kind !== 'string' && typeof o.action !== 'string') return false;
  return Object.entries(o).every(([k, v]) => k === 'timestampMs' ? Number.isFinite(v)
    : k === 'zoneKnown' ? typeof v === 'boolean' : typeof v === 'string');
}

export interface UseAndroidQuickActionsEffectParams {
  activeTimeZone: string;
  firebaseUser: User | null;
  authUser: User | null;
  nextMedicationQuick: { id: string; name: string; doseTime24?: string; timeLabel?: string } | null;
  clientIdRef: React.MutableRefObject<string>;
  persistentAlertRef: React.RefObject<ActiveAlertRef | null>;
  handleLogWaterCup: (opts?: LogWaterCupOptions) => boolean | void;
  handleToggleMedication: (medId: string, doseTime?: string, opts?: { fromRemote?: boolean; ensureTaken?: boolean; dateIso?: string; atMs?: number }) => void;
  onCompleteDayTask?: (dayTaskId: string) => void;
  onUpsertDayTask?: (task: DayTask) => void;
  onToggleQuiet?: (opts: { enabled?: boolean; minutes?: number; atMs: number }) => boolean | void;
  onCompleteBlock?: (blockId: string) => void;
  handleSnoozeAlert: (alertItem: PersistentAlertItem, minutes?: number, opts?: { localOnly?: boolean }) => void;
  handleAcknowledgeAudioAlert: (opts?: { occurrenceKey?: string; completeLocal?: () => void }) => void;
  triggerTaskAlert: (title: string, category: TaskSoundCategory, opts?: Record<string, unknown>) => void;
  emitCrossDeviceSync: EmitCrossDeviceSync;
  setActiveAudioAlert: React.Dispatch<React.SetStateAction<{ id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null>>;
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>;
  setAlarmRinging: React.Dispatch<React.SetStateAction<boolean>>;
  setSmartChargeAudioActive: React.Dispatch<React.SetStateAction<boolean>>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
  hydrationLoaded?: boolean;
  soundRepeats?: SoundRepeatMap;
  ringPauseSeconds?: number;
  vibrateSoundFamilies?: readonly AlarmFamily[];
}

export async function persistQuickAction(item: QuickAction | WaveTwoQuickAction, p: UseAndroidQuickActionsEffectParams): Promise<boolean> {
  if (item.kind === 'snooze_dismiss') return true; // SnoozeStore already scheduled the re-ring.
  if (isWaveTwoQuickAction(item)) {
    const todayIso = getDateIsoInTimeZone(p.activeTimeZone, new Date(item.timestampMs));
    const status = applyUnifiedQuickActionWithStatus(item, {
      tasks: [], patchTask: () => {}, upsertTask: p.onUpsertDayTask, habits: [], toggleHabitToday: () => {}, todayIso,
      logWaterCup: (opts) => p.handleLogWaterCup(opts),
      confirmMedication: ({ medicationId, doseTime24, undo, tappedAtMs }) => {
        const targetId = medicationId || p.nextMedicationQuick?.id;
        if (!targetId) return false;
        p.handleToggleMedication(targetId, doseTime24 || p.nextMedicationQuick?.doseTime24, { ensureTaken: !undo, dateIso: todayIso, atMs: tappedAtMs });
        return true;
      },
      requireEarlyDoseConfirm: (detail) => routeEarlyDoseConfirmation(detail, p.showToast, p.activeTimeZone),
      toggleFocus: ({ sessionId }) => { window.dispatchEvent(new CustomEvent(NATIVE_FOCUS_ACTION_EVENT, { detail: { action: 'focus_toggle', actionId: item.actionId, sessionId: sessionId ?? '' } })); return true; },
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
    saved = () => loadSavedHabits().some(h => h.id === habit && h.completedDates.includes(date));
    apply = () => window.dispatchEvent(new CustomEvent('dayrhythm:habit-complete-today', { detail: { habitId: habit, atMs: at.getTime() } }));
  } else if (item.kind === 'water') {
    const dateKey = item.zoneKnown || !item.timestampMs ? item.hydrationDateKey ?? date : date;
    return p.handleLogWaterCup({
      waterOpId: item.waterOpId || item.actionId, dateKey, requirePersistence: true,
      alertKey: item.occurrenceKey || item.alarmId,
    }) === true;
  } else if (item.kind === 'medication' && item.medicationId) {
    const id = item.medicationId;
    const med = loadSavedMedications().find(m => m.id === id);
    if (!med) return false;
    const minute = getNowMinutesInTimeZone(p.activeTimeZone, at);
    const day = medDateFromAlert(item) ?? confirmDateFor(med, item.doseTime24, date, minute);
    const keys = medDoseKeys(med);
    // A retry of an unnamed multi-dose action must confirm the dose chosen on its first attempt.
    const choice = item.actionId && !item.doseTime24 && keys.length > 1 ? 'dr.quickDose.' + item.actionId : '';
    const dose = keys.length === 1 ? keys[0] : item.doseTime24 || (choice && localStorage.getItem(choice))
      || pickDoseKey(med, day, minute, []);
    if (choice && dose) localStorage.setItem(choice, dose);
    saved = () => loadSavedMedications().some(m => m.id === id && isDoseTakenOn(m, day, dose ?? undefined));
    apply = () => p.handleToggleMedication(id, dose || undefined, { ensureTaken: true, dateIso: day, atMs: at.getTime() });
  } else if (dayTask) {
    saved = () => { const rows: unknown = JSON.parse(localStorage.getItem('dr.dayTasks.v1') ?? '[]');
      return Array.isArray(rows) && rows.some(t => t?.id === dayTask && t.completed === true); };
    apply = () => p.onCompleteDayTask?.(dayTask);
  } else if (item.blockId) {
    const id = item.blockId;
    const today = getDateIsoInTimeZone(p.activeTimeZone);
    saved = () => id.startsWith('creative_')
      ? loadSavedCreativeActivities().some(a => a.id === id.slice(9) && a.loggedDates.includes(today))
      : storedCompleted()[completedKey(today, id)] === true;
    apply = () => p.onCompleteBlock?.(id);
  } else return true;
  if (!saved()) {
    apply();
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  return saved();
}

export function useAndroidQuickActionsEffect(p: UseAndroidQuickActionsEffectParams): void {
  const latest = useRef(p);
  latest.current = p;
  const processing = useRef(new Set<string>());

  // Keep native alarm paths in sync with ring counts, gap & Alert Slider vibrate policy.
  useEffect(() => {
    const nat = getAndroidBridge();
    if (nat?.setRingPrefs) {
      const gap = Math.min(6, Math.max(1, p.ringPauseSeconds ?? 2));
      for (const [kind, rep] of nativeRingPrefs(p.soundRepeats)) try { nat.setRingPrefs(kind, rep, gap); } catch { /* ignore */ }
    }
    setVibrateSoundFamilies(p.vibrateSoundFamilies ?? DEFAULT_VIBRATE_SOUND_FAMILIES);
  }, [p.soundRepeats, p.ringPauseSeconds, p.vibrateSoundFamilies]);

  useEffect(() => {
    let retryTimer: number | undefined;
    let attempts = 0;
    let disposed = false;
    const retry = () => {
      if (disposed || retryTimer !== undefined || attempts >= 3) return;
      retryTimer = window.setTimeout(() => {
        retryTimer = undefined;
        flushAndroidPendingActions();
      }, 500 * 2 ** attempts++);
    };
    const processAndroidQuickActions = async (raw?: string | null) => {
      if (!raw || raw === '[]' || latest.current.hydrationLoaded === false) return;
      const rows: unknown = JSON.parse(raw);
      if (!Array.isArray(rows)) return;
      for (const item of rows.filter(isQuickAction)) {
        const id = item.actionId;
        const bridge = window.DayRhythmQuickActions;
        if (id && (!bridge || processing.current.has(id))) continue;
        if (id) processing.current.add(id);
        try {
          if (!id || !readReceipts().includes(id)) {
            if (!await persistQuickAction(item, latest.current)) { if (id) retry(); continue; }
            if (shouldDismissAlarmForQuickAction(item)) {
              const key = item.kind === 'snooze_dismiss' ? undefined : item.occurrenceKey;
              const uid = p.firebaseUser?.uid || p.authUser?.uid || auth.currentUser?.uid || localStorage.getItem(ACTIVE_UID_STORAGE_KEY) || '';
              const ref = { occurrenceKey: key, alertId: item.kind === 'water' ? 'water' : item.medicationId || item.alarmId, doseTime24: item.doseTime24, medicationId: item.medicationId };
              commitAlertDone({ occurrenceKey: key, alertId: ref.alertId, effectiveUid: key ? uid : '', clientId: p.clientIdRef.current, closeUi: () => {
                if (!shouldCloseActive(p.persistentAlertRef.current, { ...ref, occurrenceKey: item.occurrenceKey })) return;
                stopContinuousAlert(); p.setActiveAudioAlert(null); p.setPersistentAlert(null); p.setAlarmRinging(false);
              } });
              if (uid) void dismissActiveAlarmInCloud(uid, item.medicationId || 'all', p.clientIdRef.current, item.medicationId ? { medicationId: item.medicationId, doseTime24: item.doseTime24 } : { skipMedications: true });
              p.emitCrossDeviceSync('alarm_dismiss', 'native_action', undefined, ref);
            }
            if (id) localStorage.setItem(receiptKey, JSON.stringify([...readReceipts().slice(-255), id]));
          }
          if (id) {
            if (item.kind === 'medication') localStorage.removeItem('dr.quickDose.' + id);
            bridge?.postMessage(JSON.stringify({ actionId: id }));
          }
        } catch { if (id) retry(); }
        finally { if (id) processing.current.delete(id); }
      }
    };

    const flushAndroidPendingActions = () => {
      const androidBridge = getAndroidBridge();
      window.DayRhythmQuickActions?.postMessage(JSON.stringify({ timeZone: p.activeTimeZone }));
      if (p.hydrationLoaded === false || !androidBridge?.consumePendingNativeActions) return;
      try { void processAndroidQuickActions(androidBridge.consumePendingNativeActions()).catch(() => {}); } catch { /* ignore */ }
    };
    flushAndroidPendingActions();
    const onWaterConfirmed = () => p.handleLogWaterCup();
    const onQuickMedConfirm = () => {
      if (p.nextMedicationQuick) p.handleToggleMedication(p.nextMedicationQuick.id, p.nextMedicationQuick.doseTime24, { ensureTaken: true, dateIso: getDateIsoInTimeZone(p.activeTimeZone) });
      else p.showToast('✓ لا توجد جرعات علاج متبقية اليوم', 'success');
    };
    const onAlertSnoozed = (ev: Event) => {
      const d = (ev as CustomEvent<{
        id?: string; emoji?: string; title?: string; sourceLabel?: string; category?: TaskSoundCategory;
        isHydration?: boolean; medicationId?: string; medicationDoseTime24?: string; minutes?: number; localOnly?: boolean;
        habitId?: string; occurrenceKey?: string; dayTaskId?: string; taskId?: string; taskListId?: string;
        blockId?: string; soundFamily?: string; description?: string;
      }>).detail;
      const alertItem: PersistentAlertItem = {
        id: d?.id || `snooze_${Date.now()}`, emoji: d?.emoji || '🔔', title: d?.title || 'تذكير مؤجّل',
        sourceLabel: d?.sourceLabel || 'إيقاع اليوم', time12h: formatNow12hInTimeZone(p.activeTimeZone, 'ar'),
        category: d?.category || 'general', createdAtMs: Date.now(), durationMs: 60_000,
        isHydration: Boolean(d?.isHydration), medicationId: d?.medicationId || undefined,
        medicationDoseTime24: d?.medicationDoseTime24 || undefined, occurrenceKey: d?.occurrenceKey || undefined,
        habitId: d?.habitId || undefined, dayTaskId: d?.dayTaskId || parseDayTaskAlarmId(d?.occurrenceKey) || undefined,
        taskId: d?.taskId || undefined, taskListId: d?.taskListId || undefined, blockId: d?.blockId || undefined,
        soundFamily: isSoundFamily(d?.soundFamily) ? d.soundFamily : undefined, description: d?.description || undefined,
      };
      p.handleSnoozeAlert(alertItem, d?.minutes || 5, { localOnly: Boolean(d?.localOnly) });
    };
    const onNativeQuickActions = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (typeof detail === 'string') void processAndroidQuickActions(detail).catch(() => {});
      else flushAndroidPendingActions();
    };
    const onAlertDismissed = (ev: Event) => {
      const detail = (ev as CustomEvent<{ remote?: boolean; occurrenceKey?: string; alertId?: string; action?: string }>).detail;
      const decision = dismissDecision(p.persistentAlertRef.current, detail);
      if (decision === 'ignore') return;
      if (decision === 'close') {
        stopContinuousAlert(); stopSmartChargeCompleteAlert();
        p.setSmartChargeAudioActive(false); p.setActiveAudioAlert(null); p.setPersistentAlert(null); p.setAlarmRinging(false);
        return;
      }
      p.handleAcknowledgeAudioAlert(detail?.occurrenceKey ? { occurrenceKey: detail.occurrenceKey } : undefined);
    };
    const onCloudAlertTrigger = (ev: Event) => {
      const detail = (ev as CustomEvent<CloudAlertDetail>).detail;
      p.setAlarmRinging(true);
      const t = buildCloudAlertTrigger(detail);
      p.triggerTaskAlert(t.badge, t.kind, t.options);
    };
    const onDayTaskComplete = (ev: Event) => {
      const id = (ev as CustomEvent<{ dayTaskId?: string }>).detail?.dayTaskId;
      if (id) p.onCompleteDayTask?.(id);
    };
    const onVisible = () => { if (document.visibilityState === 'visible') flushAndroidPendingActions(); };

    const listeners: Record<string, EventListener> = {
      'dayrhythm:water-confirmed': onWaterConfirmed,
      'dayrhythm:quick-med-confirm': onQuickMedConfirm,
      'dayrhythm:alert-snoozed': onAlertSnoozed,
      'dayrhythm:native-quick-actions': onNativeQuickActions,
      'dayrhythm:alert-dismissed': onAlertDismissed,
      'dayrhythm:cloud-alert-trigger': onCloudAlertTrigger,
      [DAYTASK_COMPLETE_EVENT]: onDayTaskComplete,
    };
    for (const [event, handler] of Object.entries(listeners)) window.addEventListener(event, handler);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      disposed = true;
      window.clearTimeout(retryTimer);
      for (const [event, handler] of Object.entries(listeners)) window.removeEventListener(event, handler);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.activeTimeZone, p.emitCrossDeviceSync, p.handleAcknowledgeAudioAlert, p.handleLogWaterCup, p.handleSnoozeAlert, p.handleToggleMedication, p.nextMedicationQuick, p.showToast, p.hydrationLoaded]);
}
