import { useCallback, useEffect } from 'react';
import type React from 'react';
import type { DynamicHabit, DynamicHabitAnchor, DynamicHabitDailyOverride, DynamicHabitStatus, HabitScheduleFields } from '../types/rhythm/habits';
import type { HabitActionProposal, HabitExecutionResult } from '../types/rhythm/habits';
import type { LifeProfile } from '../types/rhythm/profile';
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
import { applyHabitDayAction, recordHabitCompletion, type HabitDayAction } from '../engines/rhythm/habitPause';
import { sendEntityDiff } from '../services/spircClient';
import { addDeletedHabitIds, bumpHabitsUpdatedAt, clearDeletedHabitIds } from '../utils/deletedHabits';

export interface UseHabitHandlersParams {
  activeTimeZone: string;
  habitsRef: React.MutableRefObject<DynamicHabit[]>;
  lifeProfileRef?: React.MutableRefObject<LifeProfile>;
  updateLifeProfileLocal?: (update: (prev: LifeProfile) => LifeProfile) => LifeProfile;
  setHabits: React.Dispatch<React.SetStateAction<DynamicHabit[]>>;
  pushToTasksVaultImmediately: (patch?: Partial<TasksVaultPayload>) => Promise<void>;
  pushFullCloudBackupImmediately: (customToken?: string, overrides?: { habits?: DynamicHabit[] }) => Promise<boolean>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
  lastServerFieldsRef?: React.MutableRefObject<Record<string, string>>;
}

export function useHabitHandlers(p: UseHabitHandlersParams) {
  const persistHabitsNext = useCallback(
    (updater: (prev: DynamicHabit[]) => DynamicHabit[]) => {
      // Sync reads the new list immediately from this ref.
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
      // Record our write before the server can echo it back.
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
      } & HabitScheduleFields & { habitDayAction?: HabitDayAction }
    ) => {
      const action = patch.habitDayAction;
      if (action) {
        const today = getDateIsoInTimeZone(p.activeTimeZone);
        const pause = p.lifeProfileRef?.current.habitPause;
        if (action.kind === 'set-pause') {
          if (!p.updateLifeProfileLocal || JSON.stringify(pause ?? null) === JSON.stringify(action.pause)) return;
          p.updateLifeProfileLocal((profile) => ({ ...profile, habitPause: action.pause }));
          if (pause) persistHabitsNext((prev) => prev.map((h) =>
            applyHabitDayAction(h, today, { kind: 'archive-pause', pause }),
          ));
        } else {
          persistHabitsNext((prev) => prev.map((h) => h.id === id ? applyHabitDayAction(h, today, action, pause) : h));
        }
        return;
      }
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
    [persistHabitsNext, p.habitsRef, p.showToast, p.activeTimeZone, p.lifeProfileRef, p.updateLifeProfileLocal]
  );

  const handleToggleHabitToday = useCallback(
    (habitId: string) => {
      const todayIso = getDateIsoInTimeZone(p.activeTimeZone);
      const pause = p.lifeProfileRef?.current.habitPause;
      let completedNow = false;
      let targetTitle = '';
      persistHabitsNext((prev) =>
        prev.map((h) => {
          if (h.id !== habitId) return h;
          completedNow = !h.completedDates.includes(todayIso);
          const next = recordHabitCompletion(h, todayIso, todayIso, completedNow, pause);
          if (next === h) return h;
          targetTitle = h.title;
          return next;
        })
      );
      if (targetTitle) p.showToast(completedNow ? `✓ تم إنجاز «${targetTitle}» اليوم` : `تم إلغاء إنجاز «${targetTitle}»`);
    },
    [p.activeTimeZone, p.lifeProfileRef, persistHabitsNext, p.showToast]
  );

  // Habit alert "تم" (web card or native): complete the habit for the day it was tapped, idempotently.
  useEffect(() => {
    const onComplete = (ev: Event) => {
      const detail = (ev as CustomEvent<{ habitId?: string; atMs?: number }>).detail;
      const habitId = detail?.habitId;
      if (!habitId) return;
      const today = getDateIsoInTimeZone(p.activeTimeZone);
      const doneIso = getDateIsoInTimeZone(p.activeTimeZone, new Date(detail.atMs || Date.now()));
      persistHabitsNext((prev) =>
        prev.map((h) => h.id === habitId ? recordHabitCompletion(h, doneIso, today, true, p.lifeProfileRef?.current.habitPause) : h)
      );
    };
    window.addEventListener('dayrhythm:habit-complete-today', onComplete);
    return () => window.removeEventListener('dayrhythm:habit-complete-today', onComplete);
  }, [p.activeTimeZone, p.lifeProfileRef, persistHabitsNext]);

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
      const { next, results, refused } = applyHabitActions(p.habitsRef.current, habitActions, todayIso, habitSaveBlockReason);
      persistHabitsNext(() => next);
      if (refused.length > 0) p.showToast(refused.join(' · '), 'error');

      return results;
    },
    [p.activeTimeZone, p.habitsRef, p.showToast, persistHabitsNext]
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
