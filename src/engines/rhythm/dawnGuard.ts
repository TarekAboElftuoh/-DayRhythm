import type { DailyRhythmPlan, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { prayerPreBuffer } from '../prayer/prayerGuard';
import { resolvePrayerWindow } from '../prayer/prayerWindows';
import { SEASONAL_SLEEP_CONSTANTS } from './seasonalSleep';

/** Today's wake minute: `plan.wakeMin` is tomorrow's. */
export const dayDawnMin = (plan: DailyRhythmPlan): number => plan.dayStartMin ?? plan.wakeMin;

/** A user wake block on the fasting wake minute: the unified Suhoor ribbon and alarm already cover it. */
export const isFastingWakeDuplicate = (
  block: { startMin: number; categoryAr?: string },
  plan: DailyRhythmPlan
): boolean =>
  Boolean(plan.isFastingToday) && block.startMin === plan.dayStartMin && /استيقاظ|wake/i.test(block.categoryAr ?? '');

/** Today's Suhoor start: the single source for the ribbon, the guard, the live alert and the native alarm. */
export function resolveSuhoorStartMin(plan: DailyRhythmPlan, profile: LifeProfile | undefined, fajrMin: number): number {
  const lead = Math.max(
    SEASONAL_SLEEP_CONSTANTS.NORMAL_WAKE_BEFORE_FAJR_MIN,
    profile?.suhoorLeadMinutes ?? SEASONAL_SLEEP_CONSTANTS.FASTING_WAKE_BEFORE_FAJR_MIN
  );
  return plan.todaySuhoorStartMin ?? Math.max(0, fajrMin - lead);
}

/** Moves a wake-anchored start past Suhoor, Fajr prayer and post-Fajr sleep; unchanged when clear of them. */
export function pushPastDawnBlocks(
  startMin: number,
  durationMin: number,
  prayers: PrayerTimeItem[],
  plan: DailyRhythmPlan,
  profile?: LifeProfile
): number {
  const fajr = prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const dhuhr = prayers.find((p) => p.id === 'dhuhr')?.adhanMinutes ?? 12 * 60;
  const fajrEnd = resolvePrayerWindow({ id: 'fajr', adhanMinutes: fajr }, profile, false, dhuhr).endMin;
  const blocks: Array<[number, number]> = [[fajr - prayerPreBuffer(profile), fajrEnd]];
  if (plan.isFastingToday) blocks.push([resolveSuhoorStartMin(plan, profile, fajr), fajr]);
  if (typeof plan.postFajrStartMin === 'number' && (plan.postFajrDurationMin ?? 0) > 0) {
    blocks.push([plan.postFajrStartMin, plan.postFajrStartMin + plan.postFajrDurationMin!]);
  }
  let start = startMin;
  for (const [s, e] of blocks.sort((a, b) => a[0] - b[0])) {
    if (start < e && start + durationMin > s) start = e;
  }
  return start;
}
