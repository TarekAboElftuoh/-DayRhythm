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
  /** Today's wake-up is this many minutes before Fajr. */
  suhoorLeadMin?: number;
  /** Today's daytime sleep (post-Fajr recovery, midday nap). */
  sleepWindows?: MinuteWindow[];
  /** End of post-Fajr sleep: the real wake-up on short nights. */
  postFajrEndMin?: number | null;
}): HydrationScheduleSlot[] {
  const { isFastingToday, activeTargetCups, fajr, maghrib, bedtimeMin } = params;
  const lead = params.suhoorLeadMin ?? SEASONAL_SLEEP_CONSTANTS.FASTING_WAKE_BEFORE_FAJR_MIN;
  const wake = Math.max(0, fajr - lead);
  const blocked: MinuteWindow[] = [...(params.prayerBlockedWindows ?? []), ...(params.sleepWindows ?? [])];
  // Tonight's bedtime; a small value means it falls after midnight.
  const bed = bedtimeMin < 12 * 60 ? bedtimeMin + 1440 : bedtimeMin;

  /** Free steps ending `buffer` minutes before bed; moves closer to bed only when cups don't fit. */
  const stepsBeforeBed = (from: number, buffer: number, count: number) => {
    const steps = freeCupSteps(from, bed - buffer, blocked);
    return steps.length >= count ? steps : freeCupSteps(from, bed - 5, blocked);
  };
  const slot = (cupIndex: number, timeMinutes: number, windowAr = ''): HydrationScheduleSlot => ({
    cupIndex,
    timeMinutes,
    windowAr,
    noteAr: '',
  });

  if (!isFastingToday) {
    const start = Math.max(wake, fajr + 20, params.postFajrEndMin ?? 0);
    const steps = stepsBeforeBed(start, 75, activeTargetCups);
    const times = spreadCups(steps.length ? steps : [Math.min(LAST_CUP_MIN, ceilToCupStep(start))], activeTargetCups);
    return times.map((t, i) => slot(i + 1, t));
  }

  // Suhoor: between today's wake-up and Fajr.
  const wanted = Math.min(2, Math.max(1, Math.floor(activeTargetCups / 4)));
  const allSuhoor = freeCupSteps(wake, fajr - 5, blocked);
  const suhoorCups = Math.min(wanted, Math.max(1, allSuhoor.length));
  const early = freeCupSteps(wake, wake + Math.max(5, lead - 10), blocked);
  const preferred = wake + Math.min(10, Math.floor(lead / 2));
  const suhoorTimes =
    suhoorCups === 1
      ? allSuhoor.length
        ? [allSuhoor.find((m) => m >= preferred) ?? allSuhoor[allSuhoor.length - 1]]
        : []
      : spreadCups(early.length >= suhoorCups ? early : allSuhoor, suhoorCups);

  // Iftar cup right at Maghrib (inside its prayer window on purpose), the rest before bed.
  const eveningCups = Math.max(1, activeTargetCups - suhoorTimes.length);
  const iftar = Math.min(LAST_CUP_MIN, ceilToCupStep(maghrib));
  const after = stepsBeforeBed(iftar + 5, 45, eveningCups - 1);
  const eveningTimes = spreadCups([iftar, ...after], eveningCups);

  const slots = suhoorTimes.map((t, i) => slot(i + 1, t, 'السحور'));
  eveningTimes.forEach((t, i) => {
    const windowAr = i === 0 ? 'عند الإفطار' : i === eveningCups - 1 ? 'قبل النوم' : '';
    const cup = slot(slots.length + 1, t, windowAr);
    // Maghrib already rings at this minute, so the cup itself stays silent.
    slots.push(i === 0 ? { ...cup, silent: true } : cup);
  });
  return slots;
}
