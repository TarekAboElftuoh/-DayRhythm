import { HydrationScheduleSlot } from '../../types/dayrhythm';
import {
  ceilToCupStep,
  freeCupSteps,
  LAST_CUP_MIN,
  MinuteWindow,
  PrayerBlockedWindow,
  spreadCups,
} from '../hydration/prayerAwareScheduler';
import { SEASONAL_SLEEP_CONSTANTS } from './seasonalSleep';

const wakeCupTime = (steps: number[], wake: number) =>
  steps.find((minute) => minute >= wake + 5) ?? steps[0];

function spreadDayCups(steps: number[], count: number, split: number): number[] {
  if (steps.length < count) return spreadCups(steps, count);
  const early = steps.filter((minute) => minute <= split);
  const late = steps.slice(early.length);
  const earlyCount = Math.min(early.length, Math.max(count - late.length, Math.round(count * 0.65)));
  return [...spreadCups(early, earlyCount), ...spreadCups(late, count - earlyCount)];
}

function spreadEveningCups(steps: number[], count: number, iftar: number): number[] {
  if (!count || steps.length < count) return spreadCups(steps, count);
  const interval = Math.min(60, (steps[steps.length - 1] - iftar) / count);
  let first = 0;
  return Array.from({ length: count }, (_, index) => {
    const target = iftar + (index + 1) * interval;
    const last = steps.length - count + index;
    let closest = first;
    while (closest < last && Math.abs(steps[closest + 1] - target) <= Math.abs(steps[closest] - target)) {
      closest++;
    }
    first = closest + 1;
    return steps[closest];
  });
}

/**
 * Today's cup times, all in minutes from 00:00 on 5-minute steps, never past 23:55,
 * outside prayer windows, and never while asleep or napping.
 */
export function buildDailyHydrationSlots(params: {
  isFastingToday: boolean;
  activeTargetCups: number;
  fajr: number;
  maghrib: number;
  bedtimeMin: number;
  prayerBlockedWindows?: PrayerBlockedWindow[];
  wakeMin?: number;
  /** Today's wake-up is this many minutes before Fajr. */
  suhoorLeadMin?: number;
  /** Today's daytime sleep (post-Fajr recovery, midday nap). */
  sleepWindows?: MinuteWindow[];
  /** End of post-Fajr sleep: the real wake-up on short nights. */
  postFajrEndMin?: number | null;
}): HydrationScheduleSlot[] {
  const { isFastingToday, activeTargetCups, fajr, maghrib, bedtimeMin } = params;
  const lead = params.suhoorLeadMin ?? SEASONAL_SLEEP_CONSTANTS.FASTING_WAKE_BEFORE_FAJR_MIN;
  if (activeTargetCups <= 0) return [];
  const wake = params.wakeMin ?? Math.max(0, fajr - lead);
  const blocked: MinuteWindow[] = [...(params.prayerBlockedWindows ?? []), ...(params.sleepWindows ?? [])];
  // Tonight's bedtime; a small value means it falls after midnight.
  const bed = bedtimeMin < 12 * 60 ? bedtimeMin + 1440 : bedtimeMin;

  const slot = (cupIndex: number, timeMinutes: number, windowAr = ''): HydrationScheduleSlot => ({
    cupIndex,
    kind: 'standard',
    timeMinutes,
    windowAr,
    noteAr: '',
  });
  const wakeSlot = (timeMinutes: number): HydrationScheduleSlot => ({
    ...slot(1, timeMinutes, isFastingToday ? 'السحور' : 'عند الاستيقاظ'),
    kind: 'wake_electrolyte',
    noteAr: isFastingToday
      ? 'كوب الاستيقاظ · تعويض سوائل النوم (ماء + إلكترولايت خفيف)'
      : 'تعويض سوائل النوم · ماء + إلكترولايت اختياري',
  });

  if (!isFastingToday) {
    const morningWake = Math.max(wake, params.postFajrEndMin ?? 0);
    const start = Math.max(morningWake, fajr + 20);
    const windows = [120, 75, 5].map((buffer) => freeCupSteps(start, bed - buffer, blocked));
    const steps = windows.find((window) => window.filter((minute) => minute >= morningWake + 5).length >= activeTargetCups)
      ?? windows[windows.length - 1];
    const first = wakeCupTime(steps, morningWake);
    if (first === undefined) return [];
    const count = activeTargetCups - 1;
    const afterFirst = steps.filter((minute) => minute > first);
    const afterGap = afterFirst.filter((minute) => minute >= first + 45);
    const available = afterGap.length >= count ? afterGap : afterFirst;
    const split = morningWake + (bed - morningWake) * 0.575;
    const times = spreadDayCups(available.length ? available : [first], count, split);
    return [wakeSlot(first), ...times.map((minute, index) => slot(index + 2, minute))];
  }

  const slots: HydrationScheduleSlot[] = [];
  const suhoor = freeCupSteps(wake, fajr - 5, blocked);
  const first = wakeCupTime(suhoor, wake);
  if (first !== undefined && activeTargetCups > 1) {
    slots.push(wakeSlot(first));
    if (activeTargetCups > 2) {
      const later = suhoor.filter((minute) => minute > first);
      const spaced = later.filter((minute) => minute >= first + 25);
      const second = spaced.filter((minute) => minute <= first + 45).at(-1) ?? spaced[0] ?? later.at(-1);
      if (second !== undefined) slots.push(slot(2, second, 'السحور'));
    }
  }

  // Iftar cup right at Maghrib (inside its prayer window on purpose), the rest before bed.
  const count = activeTargetCups - slots.length - 1;
  const iftar = Math.min(LAST_CUP_MIN, ceilToCupStep(maghrib));
  const windows = [75, 60, 45].map((buffer) => freeCupSteps(iftar + 5, bed - buffer, blocked));
  const after = windows.find((window) => window.length >= count && (window.at(-1) ?? iftar) >= iftar + 45 * count)
    ?? windows[windows.length - 1];
  // Maghrib already rings at this minute, so the cup itself stays silent.
  slots.push({ ...slot(slots.length + 1, iftar, 'عند الإفطار'), silent: true });
  for (const [index, minute] of spreadEveningCups(after, count, iftar).entries()) {
    slots.push(slot(slots.length + 1, minute, index === count - 1 ? 'قبل النوم' : ''));
  }
  return slots;
}
