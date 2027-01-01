import { useCallback } from 'react';
import type React from 'react';
import type { DynamicHabit, DynamicHabitStatus, HabitActionProposal, HabitExecutionResult } from '../types/rhythm/habits';
import type { LifeProfile } from '../types/rhythm/profile';
import type { TasksVaultPayload } from '../types/appTypes';
import { getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { stampHabitChanges } from '../utils/habitMerge';
import { applyHabitActions } from './applyHabitActions';
import { habitManualTickDate } from '../engines/rhythm/habitOccurrenceDate';
import { offerUndo } from '../components/ui/undoStore';
import { reissueDeletedHabitIds } from '../utils/deletedHabits';
import { splitLeadingEmoji } from '../services/api/blockDisplay';
import { habitSaveBlockReason } from '../engines/rhythm/habitYearCheck';
import { applyHabitDayAction, habitPauseForPlan, recordHabitCompletion } from '../engines/rhythm/habitPause';
import { dismissHabitReminders } from './habitAlarmOccurrences';
import { archiveReplacedPause } from './archiveHabitPause';
import { useHabitEvents } from './useHabitEvents';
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
  dailyRhythmPlan?: { fastingPauseLiftedIso?: string; dayStartMin?: number };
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
          persistHabitsNext((prev) => archiveReplacedPause(prev, today, pause, action.pause));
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
      const nowMin = getNowMinutesInTimeZone(p.activeTimeZone);
      const wakeMin = p.dailyRhythmPlan?.dayStartMin;
      const pause = habitPauseForPlan(p.lifeProfileRef?.current.habitPause, p.dailyRhythmPlan, todayIso);
      let completedNow = false;
      let targetTitle = '';
      let creditIso = todayIso;
      persistHabitsNext((prev) =>
        prev.map((h) => {
          if (h.id !== habitId) return h;
          creditIso = habitManualTickDate(h, todayIso, nowMin, wakeMin, pause);
          completedNow = !h.completedDates.includes(creditIso);
          const next = recordHabitCompletion(h, creditIso, todayIso, completedNow, pause);
          if (next === h) return h;
          targetTitle = h.title;
          return next;
        })
      );
      if (completedNow && targetTitle) dismissHabitReminders(habitId, creditIso, p.activeTimeZone);
      if (targetTitle) p.showToast(completedNow ? `تم إنجاز «${targetTitle}»${creditIso === todayIso ? ' اليوم' : ' للأمس'}` : `تم إلغاء إنجاز «${targetTitle}»`);
    },
    [p.activeTimeZone, p.lifeProfileRef, p.dailyRhythmPlan, persistHabitsNext, p.showToast]
  );

  useHabitEvents(p, persistHabitsNext);

  const handleDeleteHabit = useCallback(
    (habitId: string) => {
      const removed = p.habitsRef.current.find((h) => h.id === habitId);
      persistHabitsNext((prev) => prev.filter((h) => h.id !== habitId));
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
