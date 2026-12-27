import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import {
  buildMedDayContext, doseEntriesOn, doseKeyOf, isMedActiveOn, medDoseKeys, NO_TIME_DOSE_KEY,
} from '../../engines/rhythm/medDayContext';
import { resolveMedicationDosesForDay } from '../../engines/rhythm/medicationSchedule';
import { lowStockMedications, overdueTasks, type DayInsightInput } from './dayCheck';

export function reviewEvening(input: DayInsightInput) {
  const { dateIso, timeZone, plan, prayers, hydrationHistory, runtime } = input.day;
  const log = hydrationHistory.find((entry) => entry.dateKey === dateIso);
  const water = { logged: log?.cupsLogged ?? 0, target: log?.targetCups ?? plan.activeTargetCups };
  const medDay = buildMedDayContext({ dateIso, plan, prayers, profile: input.profile });
  const doses = { taken: 0, scheduled: 0 };
  for (const med of input.medications) {
    const taken = new Set(doseEntriesOn(med, dateIso).map(doseKeyOf).filter(Boolean));
    const scheduled = new Set(taken);
    if (isMedActiveOn(med, dateIso, input.travel)) {
      for (const dose of resolveMedicationDosesForDay(med, medDay).doses) {
        scheduled.add(dose.originalTime24);
      }
      if (medDoseKeys(med).includes(NO_TIME_DOSE_KEY) && !med.skippedDoseLog?.[dateIso]?.includes(NO_TIME_DOSE_KEY)) {
        scheduled.add(NO_TIME_DOSE_KEY);
      }
    }
    doses.taken += taken.size;
    doses.scheduled += scheduled.size;
  }

  const habits = {
    completed: input.habits.filter((entry) => entry.completedToday).length,
    due: input.habits.filter((entry) => entry.dueToday || entry.completedToday).length,
  };
  const focus = { sessions: 0, minutes: 0 };
  const seen = new Set<string>();
  function addFocus(id: string, minutes: number, completedAtMs: number) {
    if (seen.has(id) || !Number.isFinite(completedAtMs) || !Number.isFinite(minutes) || minutes <= 0
      || getDateIsoInTimeZone(timeZone, new Date(completedAtMs)) !== dateIso) return;
    seen.add(id);
    focus.sessions++;
    focus.minutes += minutes;
  }
  for (const result of Object.values(input.profile.focusBlockResults ?? {})) {
    addFocus(result.sessionId, result.actualMinutes, result.completedAtMs);
  }
  const session = runtime?.pomodoro?.focusSession;
  if (session?.phase === 'finished') {
    addFocus(session.id, session.elapsedMinutes, session.endsAtMs ?? session.updatedAtMs);
  }

  const suggestions = [
    lowStockMedications(input.medications, dateIso).length > 0 && 'راجع مخزون الدواء.',
    overdueTasks(input.tasks, dateIso).length > 0 && 'اختار أول مهمة متأخرة تبدأ بيها بكرة.',
    habits.completed < habits.due && 'خصص وقت بكرة لعادة ما خلصتهاش النهارده.',
    water.logged < water.target && 'وزّع أكواب الميه على اليوم من بدري.',
  ].filter((tip): tip is string => Boolean(tip)).slice(0, 3);

  return { dateIso, water, doses, habits, focus, suggestions };
}

export type EveningReview = ReturnType<typeof reviewEvening>;
