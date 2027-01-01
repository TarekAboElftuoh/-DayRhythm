import { describe, expect, it } from 'vitest';
import type { MedDoseAnchor, MedicationItem, PrayerTimeItem } from '../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { computeDailyRhythmPlan } from './dailyPlan';
import { buildMedDayContext, isDoseTakenOn, skippedDoseKeys } from './medDayContext';
import { resolveMedicationDosesForDay } from './medicationSchedule';
import { buildMedicationAlarmEntries } from './nativeAlarms';

const dateIso = '2026-12-09';
const profile = {
  ...DEFAULT_LIFE_PROFILE,
  prayerDurations: Object.freeze({ fajr: 40, dhuhr: 30, asr: 20, maghrib: 20, isha: 20, jumuah: 50 }),
};

function dayContext(isFasting = false, dhuhrMin = 720, date = dateIso, fajrMin?: number) {
  const prayers: PrayerTimeItem[] = [
    Object.freeze({
      id: 'dhuhr', nameAr: '', nameEn: 'Dhuhr', emojiPair: '',
      adhanMinutes: dhuhrMin, alarmMinutes: dhuhrMin - 10, isObligatory: true,
    }),
  ];
  if (fajrMin !== undefined) prayers.unshift(Object.freeze({
    id: 'fajr', nameAr: 'الفجر', nameEn: 'Fajr', emojiPair: '',
    adhanMinutes: fajrMin, alarmMinutes: fajrMin - 5, isObligatory: true,
  }));
  const plan = {
    ...computeDailyRhythmPlan(profile, prayers, { todayWeekday: 3, tomorrowWeekday: 4 }),
    dayStartMin: 360,
    wakeMin: 420,
    bedtimeMin: 10,
  };
  return buildMedDayContext({ dateIso: date, prayers, plan, profile, isFasting });
}

const nominal = '21:00';
const medication: MedicationItem = {
  id: 'med', name: 'Medicine', time24: nominal, times24: [nominal],
  doseNote: '', takenDateKey: '', calendarEventId: '',
};

function anchored(anchor: MedDoseAnchor): MedicationItem {
  return { ...medication, doseAnchors: { [nominal]: anchor } };
}

describe('resolveMedicationDosesForDay', () => {
  it('follows a 00:10 bedtime past midnight, on the next date of the same evening', () => {
    const { doses } = resolveMedicationDosesForDay(anchored({ ref: 'sleep', edge: 'before', offsetMin: 10 }), dayContext());
    expect(doses).toMatchObject([{ effectiveMin: 0, effectiveTime24: '00:00', nextDay: true }]);
  });

  it.each<{ anchor: MedDoseAnchor; minute: number; time24: string }>([
    { anchor: { ref: 'dhuhr', edge: 'before', offsetMin: 5 }, minute: 715, time24: '11:55' },
    { anchor: { ref: 'dhuhr', edge: 'after', offsetMin: 10 }, minute: 760, time24: '12:40' },
    { anchor: { ref: 'wake', edge: 'after', offsetMin: 10 }, minute: 370, time24: '06:10' },
    { anchor: { ref: 'sleep', edge: 'before', offsetMin: 15 }, minute: 1435, time24: '23:55' },
  ])('resolves $anchor.ref $anchor.edge to $time24 with the saved key', ({ anchor, minute, time24 }) => {
    const { doses } = resolveMedicationDosesForDay(anchored(anchor), dayContext());
    expect(doses).toEqual([{
      originalTime24: nominal, effectiveMin: minute, effectiveTime24: time24,
      wasShifted: false, shiftTarget: null, collides: false,
    }]);
  });

  it('uses the date’s Friday prayer duration', () => {
    const med = anchored({ ref: 'dhuhr', edge: 'after', offsetMin: 5 });
    const { doses } = resolveMedicationDosesForDay(med, dayContext(false, 720, '2026-12-11'));
    expect(doses[0]?.effectiveTime24).toBe('12:55');
  });

  it('applies fasting policy to the anchored minute before checking saved dose keys', () => {
    const day = dayContext(true);
    const med = {
      ...anchored({ ref: 'dhuhr', edge: 'after', offsetMin: 5 }),
      times24: [nominal, '22:00'],
    };
    const { doses } = resolveMedicationDosesForDay(med, day);
    expect(doses[0]).toMatchObject({
      originalTime24: nominal, effectiveMin: day.iftarMin, wasShifted: true, shiftTarget: 'after-maghrib',
    });
    expect(skippedDoseKeys({ ...med, fastingPolicy: 'skip' }, day)).toEqual([nominal]);
    expect(isDoseTakenOn({ ...med, doseLog: { [dateIso]: [nominal] } }, dateIso, doses[0]?.originalTime24)).toBe(true);
    expect(isDoseTakenOn({ ...med, takenDateKey: dateIso, takenDosesToday: [nominal] }, dateIso, doses[0]?.originalTime24)).toBe(true);
  });

  it('moves wake + 30 before Fajr before evaluating fasting skip, keeping the saved key', () => {
    const day = dayContext(true, 720, dateIso, 385);
    const med = { ...anchored({ ref: 'wake', edge: 'after', offsetMin: 30 }), fastingPolicy: 'skip' } satisfies MedicationItem;
    const { doses, skippedCount } = resolveMedicationDosesForDay(med, day);
    expect(skippedCount).toBe(0);
    expect(doses[0]).toMatchObject({ originalTime24: nominal, effectiveMin: 375, effectiveTime24: '06:15' });
    expect(isDoseTakenOn({ ...med, doseLog: { [dateIso]: [nominal] } }, dateIso, doses[0]?.originalTime24)).toBe(true);
  });

  it('moves the same wake anchor after Fajr when that is closer and then applies fasting policy', () => {
    const med = { ...anchored({ ref: 'wake', edge: 'after', offsetMin: 30 }), fastingPolicy: 'skip' } satisfies MedicationItem;
    const regularDay = dayContext(false, 720, dateIso, 355);
    expect(resolveMedicationDosesForDay(med, regularDay).doses[0])
      .toMatchObject({ originalTime24: nominal, effectiveMin: 395, effectiveTime24: '06:35' });
    expect(skippedDoseKeys(med, { ...regularDay, isFastingToday: true })).toEqual([nominal]);
  });

  it('uses the saved time without an anchor, anchor context, or matching prayer', () => {
    const day = dayContext();
    const fixed = { ...medication, times24: ['8:00'] };
    const missingPrayer = { ...fixed, doseAnchors: { '8:00': { ref: 'asr', edge: 'before', offsetMin: 5 } } } satisfies MedicationItem;
    const noContext = { ...day, anchorCtx: undefined };
    const fixedDose = resolveMedicationDosesForDay(fixed, day).doses[0];
    expect(fixedDose).toMatchObject({ originalTime24: '8:00', effectiveTime24: '8:00', effectiveMin: 480 });
    expect(resolveMedicationDosesForDay(missingPrayer, day).doses).toEqual([fixedDose]);
    expect(resolveMedicationDosesForDay({
      ...fixed, doseAnchors: { '8:00': { ref: 'wake', edge: 'after', offsetMin: 5 } },
    }, noContext).doses).toEqual([fixedDose]);
  });

  it('keeps the anchored native alarm ID stable while its trigger moves', () => {
    const med = {
      ...anchored({ ref: 'dhuhr', edge: 'before', offsetMin: 5 }),
      times24: [nominal, '11:55'],
    };
    const alarms = (dhuhrMin: number) => buildMedicationAlarmEntries({
      ...dayContext(false, dhuhrMin), medications: [med], todayIso: dateIso, nowMs: 0, snoozeMinutes: 5,
      msForMinuteToday: (min) => min * 60_000, isSilencedAt: () => false,
    });
    const first = alarms(720);
    const second = alarms(735);
    expect(first[0]).toMatchObject({ doseTime24: nominal, triggerAtMs: 715 * 60_000 });
    expect(second[0]).toMatchObject({ id: first[0]?.id, doseTime24: nominal, triggerAtMs: 730 * 60_000 });
    expect(first[0]?.id).toContain(nominal);
    expect(first[0]?.id).not.toBe(first[1]?.id);
  });
});
