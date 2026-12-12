import { useCallback, useEffect } from 'react';
import type React from 'react';
import type {
  DynamicHabit,
  DynamicHabitAnchor,
  DynamicHabitDailyOverride,
  DynamicHabitStatus,
  HabitActionProposal,
  HabitExecutionResult,
  HabitScheduleFields,
} from '../types/dayrhythm';
import type { TasksVaultPayload } from '../types/appTypes';
import { sanitizeDynamicHabit, sanitizeHabitId } from '../firebase/habitSanitizers';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { HABITS_STORAGE_KEY } from '../utils/appHelpers/storage';
import { refineSavedEmoji } from '../services/gemini/eventEmoji';
import { splitLeadingEmoji } from '../services/api/blockDisplay';
import { applyHabitActions } from './applyHabitActions';
import { overridesAfterSave } from '../engines/rhythm/habitMovePatch';
import { dropFromOverlapPairs } from '../engines/rhythm/habitOverlap';
import { habitSaveBlockReason } from '../engines/rhythm/habitYearCheck';
import { sendEntityDiff } from '../services/spircClient';
import { addDeletedHabitIds, bumpHabitsUpdatedAt, clearDeletedHabitIds } from '../utils/deletedHabits';

export interface UseHabitHandlersParams {
  activeTimeZone: string;
  /** The app's live habits list (also written by remote sync). */
  habitsRef: React.MutableRefObject<DynamicHabit[]>;
  setHabits: React.Dispatch<React.SetStateAction<DynamicHabit[]>>;
  pushToTasksVaultImmediately: (patch?: Partial<TasksVaultPayload>) => Promise<void>;
  pushFullCloudBackupImmediately: (customToken?: string, overrides?: { habits?: DynamicHabit[] }) => Promise<boolean>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
  lastServerFieldsRef?: React.MutableRefObject<Record<string, string>>;
}

export function useHabitHandlers(p: UseHabitHandlersParams) {
  const persistHabitsNext = useCallback(
    (updater: (prev: DynamicHabit[]) => DynamicHabit[]) => {
      // Computed from the ref, not inside setState: callers and the sync pushes see the result right away.
      const before = p.habitsRef.current;
      const next = updater(before);
      if (JSON.stringify(next) === JSON.stringify(before)) return;
      p.habitsRef.current = next;
      p.setHabits(next);
      const beforeIds = new Set(before.map((h) => h.id));
      const nextIds = new Set(next.map((h) => h.id));
      addDeletedHabitIds([...beforeIds].filter((id) => !nextIds.has(id)));
      clearDeletedHabitIds([...nextIds].filter((id) => !beforeIds.has(id)));
      bumpHabitsUpdatedAt();
      try { localStorage.setItem(HABITS_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      // Record server-known habits BEFORE pushing so the echo of our own write is not treated as remote.
      if (p.lastServerFieldsRef) {
        try { p.lastServerFieldsRef.current = { ...p.lastServerFieldsRef.current, habits: JSON.stringify(next) }; } catch { /* ignore */ }
      }
      sendEntityDiff('habit', before, next, (h) => h.id);
      void p.pushToTasksVaultImmediately({ habits: next });
      void p.pushFullCloudBackupImmediately(undefined, { habits: next });
    },
    [p.habitsRef, p.pushFullCloudBackupImmediately, p.pushToTasksVaultImmediately, p.setHabits, p.lastServerFieldsRef]
  );

  const handleAddHabit = useCallback(
    (input: {
      title: string;
      status: DynamicHabitStatus;
      anchor: DynamicHabitAnchor;
      durationMin: number;
      daysOfWeek?: number[];
      skipOnFasting?: boolean;
    } & HabitScheduleFields) => {
      const created = sanitizeDynamicHabit({
        id: sanitizeHabitId(`hab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`),
        cadence: input.cadence,
        dayOfMonth: input.dayOfMonth,
        biweeklyStartIso: input.biweeklyStartIso,
        fixedTime24: input.fixedTime24,
        magnet: input.magnet,
        reminderOnly: input.reminderOnly,
        allowOverlapWith: input.allowOverlapWith,
        lockMerge: input.lockMerge,
        suhoorPolicy: input.suhoorPolicy,
        title: input.title,
        status: input.status,
        anchor: input.anchor,
        durationMin: input.durationMin,
        daysOfWeek: input.daysOfWeek,
        skipOnFasting: input.skipOnFasting,
        completedDates: [],
      });
      const reason = habitSaveBlockReason(undefined, created, p.habitsRef.current);
      if (reason) {
        p.showToast(reason, 'error');
        return;
      }
      persistHabitsNext((prev) => [...prev, created]);
      // Saved with the offline guess: swap in Gemini's emoji if the habit is still as saved.
      const { emoji, cleanTitle } = splitLeadingEmoji(created.title, '');
      void refineSavedEmoji(cleanTitle, emoji, (next) =>
        persistHabitsNext((prev) =>
          prev.map((h) => (h.id === created.id && h.title === created.title ? { ...h, title: `${next} ${cleanTitle}` } : h))
        )
      );
      p.showToast(
        created.status === 'active'
          ? `✓ تمت إضافة العادة «${created.title}» وتسكينها تلقائياً في أوقاتك الفاضية`
          : `✓ تمت إضافة العادة المستقبلية «${created.title}»`
      );
    },
    [persistHabitsNext, p.habitsRef, p.showToast]
  );

  const handleUpdateHabit = useCallback(
    (
      id: string,
      patch: {
        title: string;
        status: DynamicHabitStatus;
        anchor: DynamicHabitAnchor;
        durationMin: number;
        daysOfWeek?: number[];
        skipOnFasting?: boolean;
        dailyOverrides?: Record<string, DynamicHabitDailyOverride>;
        completedDates?: string[];
      } & HabitScheduleFields
    ) => {
      let refused: string | null = null;
      const oldTitle = p.habitsRef.current.find((h) => h.id === id)?.title;
      persistHabitsNext((prev) =>
        prev.map((h) => {
          if (h.id !== id) return h;
          const next = sanitizeDynamicHabit({
            ...h,
            // Schedule fields only change when the form sends them (drag moves omit them).
            ...('cadence' in patch ? { cadence: patch.cadence, dayOfMonth: patch.dayOfMonth, biweeklyStartIso: patch.biweeklyStartIso } : {}),
            ...('fixedTime24' in patch ? { fixedTime24: patch.fixedTime24 } : {}),
            ...('magnet' in patch ? { magnet: patch.magnet } : {}),
            ...('reminderOnly' in patch ? { reminderOnly: patch.reminderOnly } : {}),
            ...('lockMerge' in patch ? { lockMerge: patch.lockMerge } : {}),
            ...('allowOverlapWith' in patch ? { allowOverlapWith: patch.allowOverlapWith } : {}),
            ...('suhoorPolicy' in patch ? { suhoorPolicy: patch.suhoorPolicy } : {}),
            ...(patch.completedDates ? { completedDates: patch.completedDates } : {}),
            title: patch.title,
            status: patch.status,
            anchor: patch.anchor,
            durationMin: patch.durationMin,
            daysOfWeek: patch.daysOfWeek,
            skipOnFasting: patch.skipOnFasting,
            dailyOverrides: overridesAfterSave(h, patch, getDateIsoInTimeZone(p.activeTimeZone)),
          });
          refused = habitSaveBlockReason(h, next, prev);
          return refused ? h : next;
        })
      );
      if (refused) {
        p.showToast(refused, 'error');
        return;
      }
      // Renamed: swap in the refined emoji if the habit is still as saved.
      if (oldTitle !== undefined && patch.title !== oldTitle) {
        const { emoji, cleanTitle } = splitLeadingEmoji(patch.title, '');
        void refineSavedEmoji(cleanTitle, emoji, (nextEmoji) =>
          persistHabitsNext((prev) =>
            prev.map((h) => (h.id === id && h.title === patch.title ? { ...h, title: `${nextEmoji} ${cleanTitle}` } : h))
          )
        );
      }
      p.showToast('✓ تم تحديث العادة', 'success');
    },
    [persistHabitsNext, p.habitsRef, p.showToast, p.activeTimeZone]
  );

  const handleToggleHabitToday = useCallback(
    (habitId: string) => {
      const todayIso = getDateIsoInTimeZone(p.activeTimeZone);
      let completedNow = false;
      let targetTitle = '';
      persistHabitsNext((prev) =>
        prev.map((h) => {
          if (h.id !== habitId) return h;
          targetTitle = h.title;
          const has = h.completedDates.includes(todayIso);
          completedNow = !has;
          // 60-day cap is safe: all readers check single-day includes(dateIso); DualStreaks is independent.
          const nextDates = has ? h.completedDates.filter((d) => d !== todayIso) : [...h.completedDates, todayIso].sort().slice(-60);
          return { ...h, completedDates: nextDates };
        })
      );
      if (targetTitle) p.showToast(completedNow ? `✓ تم إنجاز «${targetTitle}» اليوم` : `تم إلغاء إنجاز «${targetTitle}»`);
    },
    [p.activeTimeZone, persistHabitsNext, p.showToast]
  );

  // Habit alert "تم" (web card or native): complete the habit for the day it was tapped, idempotently.
  useEffect(() => {
    const onComplete = (ev: Event) => {
      const detail = (ev as CustomEvent<{ habitId?: string; atMs?: number }>).detail;
      const habitId = detail?.habitId;
      if (!habitId) return;
      // A queued phone "تم" may only be consumed the next day: count it where it was tapped.
      const doneIso = getDateIsoInTimeZone(p.activeTimeZone, new Date(detail.atMs || Date.now()));
      persistHabitsNext((prev) =>
        prev.map((h) =>
          h.id === habitId && !h.completedDates.includes(doneIso)
            ? { ...h, completedDates: [...h.completedDates, doneIso].sort().slice(-60) }
            : h
        )
      );
    };
    window.addEventListener('dayrhythm:habit-complete-today', onComplete);
    return () => window.removeEventListener('dayrhythm:habit-complete-today', onComplete);
  }, [p.activeTimeZone, persistHabitsNext]);

  const handleDeleteHabit = useCallback(
    (habitId: string) => {
      persistHabitsNext((prev) => dropFromOverlapPairs(prev.filter((h) => h.id !== habitId), habitId));
      p.showToast('تم حذف العادة', 'success');
    },
    [persistHabitsNext, p.showToast]
  );

  const handleToggleHabitStatus = useCallback(
    (habitId: string) => {
      let nextStatus: DynamicHabitStatus = 'active';
      let targetTitle = '';
      persistHabitsNext((prev) =>
        prev.map((h) => {
          if (h.id !== habitId) return h;
          targetTitle = h.title;
          nextStatus = h.status === 'active' ? 'planned' : 'active';
          return { ...h, status: nextStatus };
        })
      );
      if (targetTitle) {
        p.showToast(
          nextStatus === 'active'
            ? `✓ تم تفعيل «${targetTitle}» في جدول اليوم`
            : `تم تأجيل «${targetTitle}» إلى العادات المستقبلية`
        );
      }
    },
    [persistHabitsNext, p.showToast]
  );

  const handleToggleHabitLockMerge = useCallback(
    (habitId: string) => {
      let nextLocked = false;
      let targetTitle = '';
      persistHabitsNext((prev) =>
        prev.map((h) => {
          if (h.id !== habitId) return h;
          targetTitle = h.title;
          nextLocked = !h.lockMerge;
          return { ...h, lockMerge: nextLocked ? true : undefined };
        })
      );
      if (targetTitle) {
        p.showToast(nextLocked ? 'تم منع التداخل' : 'تم السماح بالتداخل');
      }
    },
    [persistHabitsNext, p.showToast]
  );

  const handleExecuteHabitActions = useCallback(
    async (habitActions: HabitActionProposal[]): Promise<HabitExecutionResult[]> => {
      const todayIso = getDateIsoInTimeZone(p.activeTimeZone);
      const results: HabitExecutionResult[] = [];
      const refused: string[] = [];

      persistHabitsNext((prev) => {
        const applied = applyHabitActions(prev, habitActions, todayIso, habitSaveBlockReason);
        results.push(...applied.results);
        refused.push(...applied.refused);
        return applied.next;
      });
      if (refused.length > 0) p.showToast(refused.join(' · '), 'error');

      return results;
    },
    [p.activeTimeZone, p.showToast, persistHabitsNext]
  );

  return {
    handleAddHabit,
    handleUpdateHabit,
    handleToggleHabitToday,
    handleDeleteHabit,
    handleToggleHabitStatus,
    handleToggleHabitLockMerge,
    handleExecuteHabitActions,
  };
}
