import { useCallback, useEffect } from 'react';
import type React from 'react';
import type { DynamicHabit, DynamicHabitStatus, HabitActionProposal, HabitExecutionResult } from '../types/rhythm/habits';
import type { LifeProfile } from '../types/rhythm/profile';
import type { TasksVaultPayload } from '../types/appTypes';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { stampHabitChanges } from '../utils/habitMerge';
import { applyHabitActions } from './applyHabitActions';
import { dropFromOverlapPairs } from '../engines/rhythm/habitOverlap';
import { offerUndo } from '../components/ui/undoStore';
import { reissueDeletedHabitIds } from '../utils/deletedHabits';
import { splitLeadingEmoji } from '../services/api/blockDisplay';
import { habitSaveBlockReason } from '../engines/rhythm/habitYearCheck';
import { applyHabitDayAction, habitPauseForPlan, recordHabitCompletion } from '../engines/rhythm/habitPause';
import { dismissHabitReminders } from './habitAlarmOccurrences';
import { HABIT_COMPLETE_EVENT } from './completeAlertItem';
import {
  buildPatchedHabit,
  createSanitizedHabit,
  scheduleHabitEmojiRefine,
  syncHabitStorageAndDiff,
  type HabitCreateInput,
  type HabitUpdatePatch,
} from './habitHandlerHelpers';

export interface UseHabitHandlersParams {
  activeTimeZone: string;
  habitsRef: React.MutableRefObject<DynamicHabit[]>;
  lifeProfileRef?: React.MutableRefObject<LifeProfile>;
  dailyRhythmPlan?: { fastingPauseLiftedIso?: string };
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
      const next = stampHabitChanges(before, updater(before));
      if (JSON.stringify(next) === JSON.stringify(before)) return;
      p.habitsRef.current = next;
      p.setHabits(next);
      syncHabitStorageAndDiff(before, next, p.lastServerFieldsRef);
      void p.pushToTasksVaultImmediately({ habits: next });
      void p.pushFullCloudBackupImmediately(undefined, { habits: next });
    },
    [p.habitsRef, p.pushFullCloudBackupImmediately, p.pushToTasksVaultImmediately, p.setHabits, p.lastServerFieldsRef]
  );

  const handleAddHabit = useCallback(
    (input: HabitCreateInput) => {
      const created = createSanitizedHabit(input);
      const reason = habitSaveBlockReason(undefined, created, p.habitsRef.current);
      if (reason) {
        p.showToast(reason, 'error');
        return;
      }
      persistHabitsNext((prev) => [...prev, created]);
      scheduleHabitEmojiRefine(created.id, created.title, persistHabitsNext);
      p.showToast(
        created.status === 'active'
          ? `أُضيفت العادة «${created.title}» وجُدولت تلقائيًا في وقت متاح`
          : `تمت إضافة العادة المؤجلة «${created.title}»`
      );
    },
    [persistHabitsNext, p.habitsRef, p.showToast]
  );

  const handleUpdateHabit = useCallback(
    (id: string, patch: HabitUpdatePatch) => {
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
          const todayPause = habitPauseForPlan(pause, p.dailyRhythmPlan, today);
          persistHabitsNext((prev) => prev.map((h) => h.id === id ? applyHabitDayAction(h, today, action, todayPause) : h));
        }
        return;
      }
      let refused: string | null = null;
      const oldTitle = p.habitsRef.current.find((h) => h.id === id)?.title;
      persistHabitsNext((prev) =>
        prev.map((h) => {
          if (h.id !== id) return h;
          const next = buildPatchedHabit(h, patch, getDateIsoInTimeZone(p.activeTimeZone));
          refused = habitSaveBlockReason(h, next, prev);
          return refused ? h : next;
        })
      );
      if (refused) {
        p.showToast(refused, 'error');
        return;
      }
      if (oldTitle !== undefined && patch.title !== oldTitle) {
        scheduleHabitEmojiRefine(id, patch.title, persistHabitsNext);
      }
      p.showToast('تم تحديث العادة', 'success');
    },
    [persistHabitsNext, p.habitsRef, p.showToast, p.activeTimeZone, p.lifeProfileRef, p.updateLifeProfileLocal, p.dailyRhythmPlan]
  );

  const handleToggleHabitToday = useCallback(
    (habitId: string) => {
      const todayIso = getDateIsoInTimeZone(p.activeTimeZone);
      const pause = habitPauseForPlan(p.lifeProfileRef?.current.habitPause, p.dailyRhythmPlan, todayIso);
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
      if (completedNow && targetTitle) dismissHabitReminders(habitId, todayIso, p.activeTimeZone);
      if (targetTitle) p.showToast(completedNow ? `تم إنجاز «${targetTitle}» اليوم` : `تم إلغاء إنجاز «${targetTitle}»`);
    },
    [p.activeTimeZone, p.lifeProfileRef, p.dailyRhythmPlan, persistHabitsNext, p.showToast]
  );

  // Habit alert "تم" (web card or native): complete the habit for the day it was tapped, idempotently.
  useEffect(() => {
    const onComplete = (ev: Event) => {
      const detail = (ev as CustomEvent<{ habitId?: string; atMs?: number }>).detail;
      const habitId = detail?.habitId;
      if (!habitId) return;
      const today = getDateIsoInTimeZone(p.activeTimeZone);
      const doneIso = getDateIsoInTimeZone(p.activeTimeZone, new Date(detail.atMs || Date.now()));
      const pause = habitPauseForPlan(p.lifeProfileRef?.current.habitPause, p.dailyRhythmPlan, today);
      persistHabitsNext((prev) => prev.map((h) => h.id === habitId ? recordHabitCompletion(h, doneIso, today, true, pause) : h));
      if (p.habitsRef.current.some((h) => h.id === habitId && h.completedDates.includes(doneIso))) {
        dismissHabitReminders(habitId, doneIso, p.activeTimeZone);
      }
    };
    window.addEventListener(HABIT_COMPLETE_EVENT, onComplete);
    return () => window.removeEventListener(HABIT_COMPLETE_EVENT, onComplete);
  }, [p.activeTimeZone, p.habitsRef, p.lifeProfileRef, p.dailyRhythmPlan, persistHabitsNext]);

  const handleDeleteHabit = useCallback(
    (habitId: string) => {
      const removed = p.habitsRef.current.find((h) => h.id === habitId);
      persistHabitsNext((prev) => dropFromOverlapPairs(prev.filter((h) => h.id !== habitId), habitId));
      if (!removed) return;
      const { emoji, cleanTitle } = splitLeadingEmoji(removed.title, '');
      offerUndo({
        id: `habit-${habitId}`,
        label: `حُذفت «${cleanTitle}»`,
        emoji: emoji || undefined,
        // The old id stays tombstoned on every device, so the habit returns under a new one.
        onUndo: () => persistHabitsNext((prev) => [...prev, ...reissueDeletedHabitIds([removed])]),
      });
    },
    [persistHabitsNext, p.habitsRef]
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
            ? `تم تفعيل «${targetTitle}» في جدول اليوم`
            : `تم تأجيل «${targetTitle}»`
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
      const pause = habitPauseForPlan(p.lifeProfileRef?.current.habitPause, p.dailyRhythmPlan, todayIso);
      const { next, results, refused } = applyHabitActions(p.habitsRef.current, habitActions, todayIso, habitSaveBlockReason, pause);
      persistHabitsNext(() => next);
      for (const done of results) {
        if (done.status === 'completed') dismissHabitReminders(done.id, todayIso, p.activeTimeZone);
      }
      if (refused.length > 0) p.showToast(refused.join(' · '), 'error');

      return results;
    },
    [p.activeTimeZone, p.habitsRef, p.lifeProfileRef, p.dailyRhythmPlan, p.showToast, persistHabitsNext]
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
