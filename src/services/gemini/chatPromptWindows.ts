import { formatMinutes12h } from '../../engines/prayerEngine';
import { computeDailyRhythmPlan } from '../../engines/lifeRhythmEngine';
import type { ChatRequestPayload } from './config';
import { sleepContextFor } from '../../engines/rhythm/sleepContext';
import { prayersForDay, profileLocationOf } from '../../engines/rhythm/dayContext';
import { resolveLocationOn } from '../../engines/schedule/travelPause';

export function buildProtectedAndFreeWindowsBlock(payload: ChatRequestPayload, todayCairo: string): string {
  const resolvedSeasonalMode = payload.seasonalSleepMode ?? payload.settingsSnapshot?.seasonalSleepMode;
  const seasonalModeTag = resolvedSeasonalMode ? resolvedSeasonalMode.replace(/_/g, '-') : null;
  const resolvedFreeWindows =
    Array.isArray(payload.freeWindows) && payload.freeWindows.length > 0
      ? payload.freeWindows
      : Array.isArray(payload.settingsSnapshot?.freeWindows)
        ? payload.settingsSnapshot.freeWindows
        : [];
  const freeWindowsLines =
    resolvedFreeWindows.length > 0
      ? resolvedFreeWindows
          .map(
            (w) =>
              `- [${w.label}] ${formatMinutes12h(w.startMin, 'ar')} – ${formatMinutes12h(w.endMin, 'ar')} (${w.durationMin} د)`
          )
          .join('\n')
      : '';

  let protectedWindowsLines = '';
  if (payload.settingsSnapshot?.lifeProfile) {
    const lp = payload.settingsSnapshot.lifeProfile;
    // A trip moves the whole day: its city, its clock and its prayer method.
    const location = resolveLocationOn(payload.settingsSnapshot.travelState, profileLocationOf(lp), todayCairo);
    const tz = location.timeZone || lp.currentTimeZone;
    const shownDay = payload.localReadState?.day;
    const prayersToday = shownDay?.prayers ?? prayersForDay(location, todayCairo, tz, lp.adhanLeadMinutes);
    const wdParsed = new Date(`${todayCairo}T12:00:00Z`).getUTCDay();
    const todayWeekday = Number.isNaN(wdParsed) ? new Date().getDay() : wdParsed;
    const planToday = shownDay?.plan ?? computeDailyRhythmPlan(lp, prayersToday, {
      ...sleepContextFor({
        location, todayIso: todayCairo, timeZone: tz, adhanLeadMinutes: lp.adhanLeadMinutes,
        calendarEvents: payload.calendarEvents, travelState: payload.settingsSnapshot.travelState,
      }),
      todayWeekday,
      tomorrowWeekday: (todayWeekday + 1) % 7,
      todayIso: todayCairo,
      timeZone: tz,
    });
    const windDownStart =
      planToday.seasonalSleep?.windDownStartMin ?? Math.max(planToday.wakeMin, planToday.bedtimeMin - 55);
    const protectedParts = [
      `- النوم: ${formatMinutes12h(planToday.bedtimeMin, 'ar')} – ${formatMinutes12h(planToday.wakeMin, 'ar')}`,
      `- التهدئة (Wind-Down): ${formatMinutes12h(windDownStart, 'ar')} – ${formatMinutes12h(planToday.bedtimeMin, 'ar')}`,
    ];
    if (planToday.suhoorStartMin !== null) {
      const fajrMin = prayersToday.find((p) => p.id === 'fajr')?.adhanMinutes ?? planToday.wakeMin;
      protectedParts.push(
        `- السحور: ${formatMinutes12h(planToday.suhoorStartMin, 'ar')} – ${formatMinutes12h(fajrMin, 'ar')}`
      );
    }
    if (planToday.qailulahStartMin !== null && planToday.qailulahDurationMin > 0) {
      protectedParts.push(
        `- القيلولة: ${formatMinutes12h(planToday.qailulahStartMin, 'ar')} – ${formatMinutes12h(planToday.qailulahStartMin + planToday.qailulahDurationMin, 'ar')}`
      );
    }
    protectedWindowsLines = `\nمحمي (ممنوع الجدولة):\n${protectedParts.join('\n')}`;
  }

  return seasonalModeTag || freeWindowsLines || protectedWindowsLines
    ? `\n\n=== النوافذ اليوم ===${
        seasonalModeTag ? `\nوضع النوم: ${seasonalModeTag}` : ''
      }${protectedWindowsLines}${
        freeWindowsLines ? `\nfreeWindows:\n${freeWindowsLines}` : ''
      }`
    : '';
}
