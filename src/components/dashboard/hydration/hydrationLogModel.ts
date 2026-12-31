import type { HydrationDayLog } from '../../../types/dayrhythm';
import { weekdayEn } from '../todayEnglish';
import { tr } from '../../../engines/i18nLive';

export type HydrationDayTone = 'exceeded' | 'met' | 'partial' | 'empty';

export interface HydrationDayView {
  dateKey: string;
  labelAr: string;
  shortLabelAr: string;
  isToday: boolean;
  cupsLogged: number;
  targetCups: number;
  extraCups: number;
  pct: number;
  barHeightPct: number;
  goalLinePct: number;
  tone: HydrationDayTone;
  statusAr: string;
  slots: boolean[];
}

export interface HydrationWeekSummary {
  days: HydrationDayView[];
  averageCups: number;
  metDays: number;
  totalDays: number;
  streakDays: number;
  bestDayCups: number;
}

const STATUS_AR: Record<HydrationDayTone, string> = {
  exceeded: 'تجاوز الهدف',
  met: 'حقق الهدف',
  partial: 'جزئي',
  empty: 'لم يُسجّل',
};

const STATUS_EN: Record<HydrationDayTone, string> = {
  exceeded: 'Over goal',
  met: 'Goal met',
  partial: 'Partial',
  empty: 'Not logged',
};

/** Computes the 7-day hydration log summary, tone classification, and streak. */
export function buildHydrationWeekSummary(history: HydrationDayLog[]): HydrationWeekSummary {
  const week = history.slice(-7);
  if (week.length === 0) {
    return { days: [], averageCups: 0, metDays: 0, totalDays: 0, streakDays: 0, bestDayCups: 0 };
  }

  const goalOf = (day: HydrationDayLog) => Math.max(1, day.targetCups);
  const scale = Math.max(...week.map((d) => Math.max(d.cupsLogged, goalOf(d)))) * 1.12;

  const days: HydrationDayView[] = week.map((day, idx) => {
    const isToday = idx === week.length - 1;
    const targetCups = goalOf(day);
    const cupsLogged = Math.max(0, day.cupsLogged);
    const extraCups = Math.max(0, cupsLogged - targetCups);
    const pct = Math.round((cupsLogged / targetCups) * 100);
    const tone: HydrationDayTone =
      cupsLogged === 0
        ? 'empty'
        : cupsLogged > targetCups
          ? 'exceeded'
          : cupsLogged === targetCups
            ? 'met'
            : 'partial';

    return {
      dateKey: day.dateKey,
      labelAr: tr(day.labelAr, weekdayEn(day.dateKey)),
      shortLabelAr: isToday ? tr('اليوم', 'Today') : tr(day.labelAr.replace(/^ال/, ''), weekdayEn(day.dateKey, 'short')),
      isToday,
      cupsLogged,
      targetCups,
      extraCups,
      pct,
      barHeightPct: Math.min(100, Math.max(0, (cupsLogged / scale) * 100)),
      goalLinePct: Math.min(100, Math.max(0, (targetCups / scale) * 100)),
      tone,
      statusAr: tr(STATUS_AR[tone], STATUS_EN[tone]),
      slots: day.slots,
    };
  });

  const averageCups = Math.round((days.reduce((s, d) => s + d.cupsLogged, 0) / days.length) * 10) / 10;
  const metDays = days.filter((d) => d.tone === 'met' || d.tone === 'exceeded').length;
  const bestDayCups = Math.max(...days.map((d) => d.cupsLogged));

  // Consecutive goal-met days ending today, or ending yesterday if today is still in progress.
  let streakDays = 0;
  const lastIdx = days.length - 1;
  const startIdx = days[lastIdx].tone === 'met' || days[lastIdx].tone === 'exceeded' ? lastIdx : lastIdx - 1;
  for (let i = startIdx; i >= 0; i -= 1) {
    if (days[i].tone === 'met' || days[i].tone === 'exceeded') streakDays += 1;
    else break;
  }

  return { days, averageCups, metDays, totalDays: days.length, streakDays, bestDayCups };
}
