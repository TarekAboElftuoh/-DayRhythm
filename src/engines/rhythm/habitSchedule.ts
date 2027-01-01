import type { DailyRhythmPlan, DynamicHabit, HabitSunSessions, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { anchorWindowStart, getHabitAnchorWindow, resolveWeekdayFromIso } from './habitAnchors';
import { pushPastDawnBlocks } from './dawnGuard';
import type { HabitMagnetSlots } from './habitMagnet';

function isoToUtcDay(iso: string): number | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
}

/** True when the habit's cadence (daily / weekly / biweekly / monthly) is due on todayIso. */
export function isHabitCadenceDue(habit: DynamicHabit, todayIso: string, weekday: number | null): boolean {
  const wd = weekday ?? resolveWeekdayFromIso(todayIso);
  const days = habit.daysOfWeek ?? [];
  const cadence = habit.cadence ?? (days.length > 0 ? 'weekly' : 'daily');
  if (cadence === 'daily') return true;
  if (cadence === 'monthly') {
    const from = habit.intervalStartIso ? isoToUtcDay(habit.intervalStartIso) : null;
    const now = isoToUtcDay(todayIso);
    if (habit.intervalDays && from !== null && now !== null) {
      return (((now - from) % habit.intervalDays) + habit.intervalDays) % habit.intervalDays === 0;
    }
    const m = todayIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return false;
    const lastDay = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
    const want = Math.min(Math.max(1, Math.round(habit.dayOfMonth ?? 1)), lastDay);
    return Number(m[3]) === want;
  }
  const weekdayOk = days.length === 0 || (wd !== null && days.includes(wd));
  if (cadence === 'weekly') return weekdayOk;
  // biweekly: same 14-day phase as the anchor date (anchored by week, not by day, when weekdays are picked)
  const startDay = habit.biweeklyStartIso ? isoToUtcDay(habit.biweeklyStartIso) : null;
  const todayDay = isoToUtcDay(todayIso);
  if (startDay === null || todayDay === null) return weekdayOk;
  if (days.length === 0) return (((todayDay - startDay) % 14) + 14) % 14 === 0;
  const startWd = new Date(startDay * 86_400_000).getUTCDay();
  const weekStartWd = habit.biweeklyWeekStart === 6 ? 6 : 0;
  const weekStart = startDay - ((startWd - weekStartWd + 7) % 7);
  const weeksApart = Math.floor((todayDay - weekStart) / 7);
  return weekdayOk && ((weeksApart % 2) + 2) % 2 === 0;
}

export function parseHabitFixedMin(habit: Pick<DynamicHabit, 'fixedTime24'>): number | null {
  const m = habit.fixedTime24?.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return v >= 0 && v < 1440 ? v : null;
}

/** Best-known start minute for a habit today (alarm time): today override → fixed time → magnet → anchor window. */
export function resolveHabitAlarmMin(
  habit: DynamicHabit,
  todayIso: string,
  prayers: PrayerTimeItem[],
  plan: DailyRhythmPlan,
  profile?: LifeProfile,
  sunSessions?: HabitSunSessions,
  /** From resolveMagnetSlots over all habits (stacking needs the whole list). */
  magnetSlots?: HabitMagnetSlots
): number | null {
  const ov = habit.dailyOverrides?.[todayIso];
  if (ov?.unplaced) return null;
  const fixed = parseHabitFixedMin(habit);
  const keptLink = Boolean(habit.magnet && fixed === null && ov?.keepLink === true);
  if (typeof ov?.startMin === 'number' && !keptLink) return ov.startMin;
  const anchor = keptLink ? habit.anchor : (ov?.anchor ?? habit.anchor);
  const dur = habit.reminderOnly ? 0 : (ov?.durationMin ?? habit.durationMin) || 30;
  if (fixed !== null) return anchor === 'after-wake' ? pushPastDawnBlocks(fixed, dur, prayers, plan, profile) : fixed;
  const magnet = magnetSlots?.get(habit.id);
  if (magnet) return magnet.blocked ? null : magnet.startMin;
  const win = getHabitAnchorWindow(anchor, prayers, plan, profile, sunSessions, dur);
  return win ? (win.preferEnd ? anchorWindowStart(win, dur) : win.start) : null;
}
