import type { HydrationScheduleSlot } from '../../types/dayrhythm';
import { fastingCurve } from '../hydration/fastingCurve';
import { cupGaps, hydrationRules, normalizeWake, type PreviousIsha } from '../hydration/hydrationRules';
import { normalCurve } from '../hydration/normalCurve';
import type { MinuteWindow, PrayerBlockedWindow } from '../hydration/prayerAwareScheduler';
import { SEASONAL_SLEEP_CONSTANTS } from './seasonalSleep';

interface DailyHydrationInput {
  isFastingToday: boolean;
  activeTargetCups: number;
  fajr: number;
  maghrib: number;
  bedtimeMin: number;
  prayerBlockedWindows?: readonly PrayerBlockedWindow[];
  wakeMin?: number;
  /** Today's wake-up is this many minutes before Fajr. */
  suhoorLeadMin?: number;
  /** Today's daytime sleep (post-Fajr recovery, midday nap). */
  sleepWindows?: readonly MinuteWindow[];
  /** End of post-Fajr sleep: the real wake-up on short nights. */
  postFajrEndMin?: number | null;
  cupSizeMl?: number;
  previousIsha?: PreviousIsha;
}

function cup(timeMinutes: number, windowAr = ''): Omit<HydrationScheduleSlot, 'cupIndex'> {
  return { timeMinutes, windowAr, kind: 'standard', noteAr: '' };
}

const SUHOOR_NOTE = 'كوب الاستيقاظ · تعويض سوائل النوم (ماء + إلكترولايت خفيف)';

export function buildDailyHydrationSchedule(params: DailyHydrationInput): {
  slots: HydrationScheduleSlot[];
  capDeficitCups: number;
} {
  const { isFastingToday, activeTargetCups, fajr, maghrib, bedtimeMin } = params;
  const target = Number.isFinite(activeTargetCups) ? Math.max(0, Math.floor(activeTargetCups)) : 0;
  if (!target) return { slots: [], capDeficitCups: 0 };
  const lead = params.suhoorLeadMin ?? SEASONAL_SLEEP_CONSTANTS.FASTING_WAKE_BEFORE_FAJR_MIN;
  const dayStart = normalizeWake(params.wakeMin ?? fajr - lead, fajr);
  const bed = bedtimeMin < 720 ? bedtimeMin + 1440 : bedtimeMin;
  const prayers = params.prayerBlockedWindows ?? [];
  const rules = hydrationRules(prayers, params.sleepWindows ?? [], maghrib, params.previousIsha);
  const gaps = cupGaps(params.cupSizeMl);
  let cups: Omit<HydrationScheduleSlot, 'cupIndex'>[];

  if (isFastingToday) {
    const { suhoor, iftar, iftarElectrolyte, afterIftar } = fastingCurve({ target, dayStart, fajr, maghrib, bed, gaps, prayers, rules });
    cups = suhoor.map((minute, index) => index === 0
      ? { ...cup(minute, 'السحور'), kind: 'wake_electrolyte', noteAr: SUHOOR_NOTE }
      : cup(minute, 'السحور'));
    if (iftar !== undefined) {
      cups.push({
        ...cup(iftar, 'عند الإفطار'),
        kind: iftarElectrolyte ? 'wake_electrolyte' : 'standard',
        noteAr: iftarElectrolyte ? 'تعويض السوائل بعد الصيام · ماء + إلكترولايت اختياري' : '',
        silent: true,
      });
    }
    cups.push(...afterIftar.map((minute, index) => cup(minute, index === afterIftar.length - 1 ? 'قبل النوم' : '')));
  } else {
    const morningWake = Math.max(dayStart, params.postFajrEndMin ?? dayStart);
    cups = normalCurve(target, morningWake, bed, gaps, rules).map((minute, index) => index === 0
      ? { ...cup(minute, 'عند الاستيقاظ'), kind: 'wake_electrolyte', noteAr: 'تعويض سوائل النوم · ماء + إلكترولايت اختياري' }
      : cup(minute));
  }

  const slots = cups.map((slot, index) => ({ ...slot, cupIndex: index + 1 }));
  return { slots, capDeficitCups: target - slots.length };
}

/** Today's cups, with the same indexed slot array used by log, timeline and alarm consumers. */
export function buildDailyHydrationSlots(params: DailyHydrationInput): HydrationScheduleSlot[] {
  return buildDailyHydrationSchedule(params).slots;
}
