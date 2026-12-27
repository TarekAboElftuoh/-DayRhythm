import { describe, expect, it } from 'vitest';
import type { MedicationItem, PrayerTimeItem } from '../../types/dayrhythm';
import { resolveFastingOverride } from '../../app/useCoreProfileState';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { resolveDailyFasting } from './dailyFasting';
import { computeDailyRhythmPlan } from './dailyPlan';
import { medDayContextOn, skippedDoseKeys } from './medDayContext';
import { resolveMedicationDosesForDay } from './medicationSchedule';

const PRAYERS: PrayerTimeItem[] = [
  { id: 'fajr', nameAr: 'الفجر', nameEn: 'Fajr', emojiPair: '🌅', adhanMinutes: 5 * 60, alarmMinutes: 5 * 60, isObligatory: true },
  { id: 'sunrise', nameAr: 'الشروق', nameEn: 'Sunrise', emojiPair: '☀️', adhanMinutes: 6 * 60 + 20, alarmMinutes: 6 * 60 + 20, isObligatory: false },
  { id: 'dhuhr', nameAr: 'الظهر', nameEn: 'Dhuhr', emojiPair: '☀️', adhanMinutes: 12 * 60, alarmMinutes: 12 * 60, isObligatory: true },
  { id: 'asr', nameAr: 'العصر', nameEn: 'Asr', emojiPair: '🌤️', adhanMinutes: 15 * 60, alarmMinutes: 15 * 60, isObligatory: true },
  { id: 'maghrib', nameAr: 'المغرب', nameEn: 'Maghrib', emojiPair: '🌇', adhanMinutes: 17 * 60 + 30, alarmMinutes: 17 * 60 + 30, isObligatory: true },
  { id: 'isha', nameAr: 'العشاء', nameEn: 'Isha', emojiPair: '🌙', adhanMinutes: 19 * 60, alarmMinutes: 19 * 60, isObligatory: true },
];

const FASTING_PROFILE = {
  ...DEFAULT_LIFE_PROFILE,
  fastingDays: [1, 2, 4], // Mon, Tue, Thu
};

describe('one-tap fasting -> normal day override', () => {
  it('switches today to normal in resolveDailyFasting while preserving autoFastToday and tomorrow', () => {
    const auto = resolveDailyFasting(FASTING_PROFILE, {
      todayWeekday: 1,
      tomorrowWeekday: 2,
      todayIso: '2026-12-21',
      tomorrowIso: '2026-12-22',
      fastingOverride: 'auto',
    });
    expect(auto.isFastingToday).toBe(true);
    expect(auto.autoFastToday).toBe(true);
    expect(auto.isFastingTomorrow).toBe(true);

    const broken = resolveDailyFasting(FASTING_PROFILE, {
      todayWeekday: 1,
      tomorrowWeekday: 2,
      todayIso: '2026-12-21',
      tomorrowIso: '2026-12-22',
      fastingOverride: 'normal',
    });
    expect(broken.isFastingToday).toBe(false);
    expect(broken.autoFastToday).toBe(true);
    expect(broken.fastingReasonAr).toBe('إفطار مستثنى لليوم');
    expect(broken.isFastingTomorrow).toBe(true);
  });

  it('switches hydration, meals/suhoor, and plan schedule to normal-day rules without affecting tomorrow', () => {
    const fastingPlan = computeDailyRhythmPlan(FASTING_PROFILE, PRAYERS, {
      todayWeekday: 1,
      tomorrowWeekday: 2,
      todayIso: '2026-12-21',
      tomorrowIso: '2026-12-22',
      fastingOverride: 'auto',
    });
    const normalPlan = computeDailyRhythmPlan(FASTING_PROFILE, PRAYERS, {
      todayWeekday: 1,
      tomorrowWeekday: 2,
      todayIso: '2026-12-21',
      tomorrowIso: '2026-12-22',
      fastingOverride: 'normal',
    });

    expect(fastingPlan.isFastingToday).toBe(true);
    expect(fastingPlan.todaySuhoorStartMin).not.toBeNull();
    expect(fastingPlan.hydrationSlots.some((s) => s.windowAr === 'السحور' || s.windowAr === 'عند الإفطار')).toBe(true);

    expect(normalPlan.isFastingToday).toBe(false);
    expect(normalPlan.autoFastToday).toBe(true);
    expect(normalPlan.todaySuhoorStartMin).toBeNull();
    expect(normalPlan.hydrationSlots[0]?.windowAr).toBe('عند الاستيقاظ');
    expect(normalPlan.hydrationSlots.some((s) => s.windowAr === 'السحور' || s.windowAr === 'عند الإفطار')).toBe(false);
    expect(normalPlan.hydrationSlots.some((s) => s.timeMinutes > 6 * 60 + 20 && s.timeMinutes < 17 * 60 + 30)).toBe(true);
    // Tomorrow remains a fasting day with Suhoor intact
    expect(normalPlan.isFastingTomorrow).toBe(true);
    expect(normalPlan.suhoorStartMin).not.toBeNull();
  });

  it('does not let an active fasting habitPause override an explicit normal-day choice', () => {
    const profileWithFastingPause = {
      ...FASTING_PROFILE,
      habitPause: { kind: 'fasting' as const, startDate: '2026-12-20', endDate: '2026-12-25' },
    };
    const broken = computeDailyRhythmPlan(profileWithFastingPause, PRAYERS, {
      todayWeekday: 1,
      tomorrowWeekday: 2,
      todayIso: '2026-12-21',
      tomorrowIso: '2026-12-22',
      fastingOverride: 'normal',
    });
    expect(broken.isFastingToday).toBe(false);
    expect(broken.habitPause).toBeUndefined();
    expect(broken.hydrationSlots[0]?.windowAr).toBe('عند الاستيقاظ');
    expect(broken.hydrationSlots.some((s) => s.windowAr === 'عند الإفطار')).toBe(false);

    // Non-fasting habit pauses (e.g. illness) stay intact when breaking a fast
    const profileWithIllnessPause = {
      ...FASTING_PROFILE,
      habitPause: { kind: 'illness' as const, startDate: '2026-12-20', endDate: '2026-12-25' },
    };
    const brokenWhileIll = computeDailyRhythmPlan(profileWithIllnessPause, PRAYERS, {
      todayWeekday: 1,
      tomorrowWeekday: 2,
      todayIso: '2026-12-21',
      tomorrowIso: '2026-12-22',
      fastingOverride: 'normal',
    });
    expect(brokenWhileIll.habitPause?.kind).toBe('illness');
  });

  it('switches medication timing and skipped doses to normal-day rules for today only', () => {
    const shiftMed: MedicationItem = {
      id: 'med-shift',
      name: 'فيتامين د',
      time24: '12:00',
      doseNote: '',
      takenDateKey: '',
      calendarEventId: '',
      fastingPolicy: 'after-maghrib',
      takenDates: [],
    };
    const skipMed: MedicationItem = {
      id: 'med-skip',
      name: 'مكمل نهاري',
      time24: '13:00',
      doseNote: '',
      takenDateKey: '',
      calendarEventId: '',
      fastingPolicy: 'skip',
      takenDates: [],
    };

    const fastingPlan = computeDailyRhythmPlan(FASTING_PROFILE, PRAYERS, {
      todayWeekday: 1,
      tomorrowWeekday: 2,
      todayIso: '2026-12-21',
      tomorrowIso: '2026-12-22',
      fastingOverride: 'auto',
    });
    const normalPlan = computeDailyRhythmPlan(FASTING_PROFILE, PRAYERS, {
      todayWeekday: 1,
      tomorrowWeekday: 2,
      todayIso: '2026-12-21',
      tomorrowIso: '2026-12-22',
      fastingOverride: 'normal',
    });

    const common = { todayIso: '2026-12-21', prayers: PRAYERS, profile: FASTING_PROFILE, timeZone: 'Africa/Cairo' };
    const fastCtx = medDayContextOn('2026-12-21', { ...common, plan: fastingPlan });
    const normalCtx = medDayContextOn('2026-12-21', { ...common, plan: normalPlan });
    const tomorrowCtx = medDayContextOn('2026-12-22', { ...common, plan: normalPlan });

    expect(fastCtx.isFastingToday).toBe(true);
    expect(resolveMedicationDosesForDay(shiftMed, fastCtx).doses[0]?.wasShifted).toBe(true);
    expect(skippedDoseKeys(skipMed, fastCtx)).toEqual(['13:00']);

    expect(normalCtx.isFastingToday).toBe(false);
    const normalDose = resolveMedicationDosesForDay(shiftMed, normalCtx).doses[0];
    expect(normalDose?.wasShifted).toBe(false);
    expect(normalDose?.effectiveMin).toBe(12 * 60);
    expect(skippedDoseKeys(skipMed, normalCtx)).toEqual([]);

    // Tomorrow still evaluates as a scheduled fasting day
    expect(tomorrowCtx.isFastingToday).toBe(true);
  });

  it('scopes fastingOverride strictly to today via resolveFastingOverride', () => {
    expect(resolveFastingOverride('normal', '2026-12-21', '2026-12-21')).toBe('normal');
    expect(resolveFastingOverride('normal', '2026-12-21', '2026-12-22')).toBe('auto');
  });
});
