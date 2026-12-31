import { useCallback } from 'react';
import type React from 'react';
import type {
  CalendarActionProposal,
  CalendarExecutionResult,
  CreativeActivityActionProposal,
  CreativeActivityItem,
  CreativeActivityPlacement,
  CreativeCadence,
  CreativeExecutionResult,
} from '../types/dayrhythm';
import type { TasksVaultPayload } from '../types/appTypes';
import { sanitizeCreativeActivityId, sanitizeCreativeActivityItem } from '../firebase/habitSanitizers';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { CREATIVE_STORAGE_KEY } from '../utils/appHelpers/storage';
import { applyThenRun, writeStorage } from '../utils/persistedSetter';
import type { FullDayRhythmCloudBackup } from '../services/googleDriveStorage';

export interface UseCreativeHandlersParams {
  activeTimeZone: string;
  setCreativeActivities: React.Dispatch<React.SetStateAction<CreativeActivityItem[]>>;
  pushToTasksVaultImmediately: (patch?: Partial<TasksVaultPayload>) => Promise<void>;
  pushFullCloudBackupImmediately: (customToken?: string, overrides?: Partial<FullDayRhythmCloudBackup>) => Promise<boolean>;
  handleExecuteCalendarActions: (
    actions: CalendarActionProposal[]
  ) => Promise<{ googleSynced: boolean; results: CalendarExecutionResult[] }>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useCreativeHandlers(p: UseCreativeHandlersParams) {
  /** `reduce` stays pure; storage and sync run once, outside the state updater. */
  const commitActivities = useCallback(
    (reduce: (prev: CreativeActivityItem[]) => CreativeActivityItem[]) =>
      applyThenRun(p.setCreativeActivities, reduce, (next) => {
        writeStorage(CREATIVE_STORAGE_KEY, JSON.stringify(next));
        void p.pushToTasksVaultImmediately({ creativeActivities: next });
        void p.pushFullCloudBackupImmediately(undefined, { creativeActivities: next });
      }),
    [p.pushFullCloudBackupImmediately, p.pushToTasksVaultImmediately, p.setCreativeActivities]
  );

  const handleAddCreativeActivity = useCallback(
    (input: {
      name: string;
      emoji?: string;
      cadence?: CreativeCadence;
      goalCount?: number;
      weeklyGoalSessions: number;
      sessionMinutes: number;
      expiresOnDate?: string;
    }) => {
      const cadence: CreativeCadence = input.cadence ?? 'weekly';
      const goalCount = input.goalCount ?? input.weeklyGoalSessions;
      const act = sanitizeCreativeActivityItem({
        id: sanitizeCreativeActivityId(
          `cr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
        ),
        name: input.name,
        emoji: input.emoji || '🎨',
        cadence,
        goalCount,
        weeklyGoalSessions: Math.min(14, goalCount),
        sessionMinutes: input.sessionMinutes,
        loggedDates: [],
        scheduledTime24: '',
        calendarEventId: '',
        expiresOnDate: input.expiresOnDate ?? '',
      });
      void commitActivities((prev) => [...prev, act]);
      p.showToast(`أُضيف نشاط «${act.name}» وسيُجدول تلقائيًا في وقت متاح`, 'success');
      return act;
    },
    [commitActivities, p.showToast]
  );

  const handleDeleteCreativeActivity = useCallback(
    (id: string) => {
      void commitActivities((prev) => prev.filter((a) => a.id !== id));
      p.showToast('تم حذف النشاط الإبداعي', 'success');
    },
    [commitActivities, p.showToast]
  );

  const handleScheduleCreativeInCalendar = useCallback(
    async (placement: CreativeActivityPlacement) => {
      if (!placement.suggestedSlot) {
        p.showToast('لا يكفي وقت اليوم — جدوِله غدًا عبر Gemini', 'warning');
        return;
      }
      const action: CalendarActionProposal = {
        operation: 'create',
        calendarId: 'primary',
        title: `${placement.activity.emoji} ${placement.activity.name}`,
        dateIso: getDateIsoInTimeZone(p.activeTimeZone),
        startTime24: placement.suggestedSlot.time24,
        durationMinutes: placement.activity.sessionMinutes,
        description: `نشاط إبداعي مجدول في وقت متاح · الهدف: ${placement.goalInPeriod} جلسات (${placement.periodLabelAr})`,
      };
      const res = await p.handleExecuteCalendarActions([action]);
      const createdId = res.results[0]?.id ?? '';
      await commitActivities((prev) =>
        prev.map((a) => {
          if (a.id !== placement.activity.id) return a;
          return {
            ...a,
            scheduledTime24: placement.suggestedSlot!.time24,
            calendarEventId: createdId || a.calendarEventId,
          };
        })
      );
    },
    [commitActivities, p.activeTimeZone, p.handleExecuteCalendarActions, p.showToast]
  );

  const handleExecuteCreativeActions = useCallback(
    async (
      creativeActions: CreativeActivityActionProposal[],
      linkedCalendarIds?: Record<string, string>
    ): Promise<CreativeExecutionResult[]> => {
      const todayIso = getDateIsoInTimeZone(p.activeTimeZone);
      // Ids are made here so a re-run reducer is stable.
      const newIds = creativeActions.map((act) =>
        sanitizeCreativeActivityId(act.activityId || `cr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`));
      let results: CreativeExecutionResult[] = [];

      await commitActivities((prev) => {
        results = [];
        let next = [...prev];
        for (const [index, act] of creativeActions.entries()) {
          const op = act.operation;
          // The model may omit the name; an empty one would match (or create) the wrong activity.
          const name = typeof act.name === 'string' ? act.name.trim() : '';
          const same = (a: CreativeActivityItem) =>
            Boolean((act.activityId && a.id === act.activityId) || (name && a.name.trim() === name));
          if (op === 'remove') {
            const target = next.find(same);
            if (target) {
              next = next.filter((a) => a.id !== target.id);
              results.push({ name: target.name, operation: 'remove', status: 'removed', id: target.id });
            }
          } else if (op === 'log_session' || op === 'log_today') {
            const partial = name ? next.filter((a) => a.name.includes(name)) : [];
            const target = next.find(same) ?? (partial.length === 1 ? partial[0] : undefined);
            if (target) {
              const nextDates = target.loggedDates.includes(todayIso) ? target.loggedDates : [...target.loggedDates, todayIso].slice(-30);
              next = next.map((a) => (a.id === target.id ? { ...target, loggedDates: nextDates } : a));
              results.push({ name: target.name, operation: 'log_session', status: 'logged', id: target.id });
            }
          } else {
            const existing = next.find(same);
            if (!existing && !name) continue;
            const calId = linkedCalendarIds?.[act.name] ?? '';
            if (existing) {
              const nextCadence = act.cadence ?? existing.cadence ?? 'weekly';
              const nextGoal = act.goalCount ?? act.weeklyGoalSessions ?? existing.goalCount ?? existing.weeklyGoalSessions;
              const updated = sanitizeCreativeActivityItem({
                ...existing,
                name: act.name || existing.name,
                emoji: act.emoji ?? existing.emoji,
                cadence: nextCadence,
                goalCount: nextGoal,
                weeklyGoalSessions: Math.min(14, nextGoal),
                sessionMinutes: act.sessionMinutes ?? existing.sessionMinutes,
                scheduledTime24: act.scheduledTime24 ?? existing.scheduledTime24,
                calendarEventId: calId || existing.calendarEventId,
                expiresOnDate: act.expiresOnDate ?? existing.expiresOnDate,
              });
              next = next.map((a) => (a.id === existing.id ? updated : a));
              results.push({ name: updated.name, operation: 'update', status: 'updated', id: updated.id });
            } else {
              const nextCadence: CreativeCadence = act.cadence ?? 'weekly';
              const nextGoal = act.goalCount ?? act.weeklyGoalSessions ?? (nextCadence === 'daily' ? 1 : nextCadence === 'monthly' ? 8 : 3);
              const created = sanitizeCreativeActivityItem({
                id: newIds[index],
                name: act.name,
                emoji: act.emoji ?? '🎨',
                cadence: nextCadence,
                goalCount: nextGoal,
                weeklyGoalSessions: Math.min(14, nextGoal),
                sessionMinutes: act.sessionMinutes ?? 30,
                loggedDates: [],
                scheduledTime24: act.scheduledTime24 ?? '',
                calendarEventId: calId,
                expiresOnDate: act.expiresOnDate ?? '',
              });
              next = [...next, created];
              results.push({ name: created.name, operation: 'add', status: 'added', id: created.id });
            }
          }
        }
        return next;
      });
      return results;
    },
    [commitActivities, p.activeTimeZone]
  );

  return {
    handleAddCreativeActivity,
    handleDeleteCreativeActivity,
    handleScheduleCreativeInCalendar,
    handleExecuteCreativeActions,
  };
}
