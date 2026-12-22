import { expect, it } from 'vitest';
import type { MedicationItem } from '../../types/dayrhythm';
import { buildMedicationAlarmEntries } from '../lifeRhythmEngine';

it('reflects shifted and skipped medication doses in Android alarm payloads for fasting day only', () => {
  const fajrMin = 4 * 60 + 30;
  const maghribMin = 18 * 60;
  const meds: MedicationItem[] = [
    {
      id: 'med_morning',
      name: 'أوميجا 3',
      time24: '08:00',
      times24: ['08:00'],
      fastingPolicy: 'auto-nearest',
      doseNote: '',
      takenDateKey: '',
      calendarEventId: '',
    },
    {
      id: 'med_skip',
      name: 'مكمل نهاري',
      time24: '13:00',
      times24: ['13:00'],
      fastingPolicy: 'skip',
      doseNote: '',
      takenDateKey: '',
      calendarEventId: '',
    },
  ];

  const baseMs = Date.UTC(2026, 10, 28, 0, 0, 0);
  const common = {
    medications: meds,
    todayIso: '2026-11-28',
    todayWeekday: 6,
    fajrMin,
    maghribMin,
    nowMs: baseMs,
    snoozeMinutes: 5,
    msForMinuteToday: (min: number) => baseMs + min * 60_000,
    isSilencedAt: () => false,
  };

  const fastingAlarms = buildMedicationAlarmEntries({ ...common, isFastingToday: true });
  expect(fastingAlarms).toHaveLength(1);
  expect(fastingAlarms[0].id).toBe('med_2026-11-28_med_morning_04:15');
  expect(fastingAlarms[0].triggerAtMs).toBe(baseMs + (4 * 60 + 15) * 60_000);

  const normalAlarms = buildMedicationAlarmEntries({ ...common, isFastingToday: false });
  expect(normalAlarms).toHaveLength(2);
  expect(normalAlarms.map((a) => a.id)).toEqual([
    'med_2026-11-28_med_morning_08:00',
    'med_2026-11-28_med_skip_13:00',
  ]);
});

it('emits a one-time catch-up alarm when fast is broken mid-day after restored dose times passed', () => {
  const fajrMin = 4 * 60 + 30;
  const maghribMin = 18 * 60;
  const baseMs = Date.UTC(2026, 10, 28, 0, 0, 0);
  const at1530Ms = baseMs + (15 * 60 + 30) * 60_000;
  const mk = (id: string, time24: string, fastingPolicy: MedicationItem['fastingPolicy']): MedicationItem => ({
    id, name: id, time24, times24: [time24], fastingPolicy, doseNote: '', takenDateKey: '', calendarEventId: '',
  });
  const meds: MedicationItem[] = [
    mk('med_auto', '14:00', 'auto-nearest'),
    mk('med_maghrib', '14:00', 'after-maghrib'),
    mk('med_skip', '13:00', 'skip'),
    mk('med_unchanged', '14:00', 'unchanged'),
    mk('med_fajr', '08:00', 'auto-nearest'),
  ];
  const common = {
    medications: meds,
    todayIso: '2026-11-28',
    fajrMin,
    maghribMin,
    nowMs: at1530Ms,
    snoozeMinutes: 5,
    msForMinuteToday: (min: number) => baseMs + min * 60_000,
    isSilencedAt: () => false,
  };

  // Breaking fast at 15:30: auto-nearest (14:00), after-maghrib (14:00), and skip (13:00) get catch-up reminders.
  const catchUp = buildMedicationAlarmEntries({ ...common, isFastingToday: false, fastingBrokenToday: true });
  expect(catchUp.map((a) => a.medicationId)).toEqual(['med_auto', 'med_maghrib', 'med_skip']);
  expect(catchUp.every((a) => a.triggerAtMs === at1530Ms + 5_000)).toBe(true);

  // Once suppressed (fired/dismissed), catch-up does not repeat.
  const fired = new Set(catchUp.map((a) => a.occurrenceKey));
  const afterFired = buildMedicationAlarmEntries({
    ...common, isFastingToday: false, fastingBrokenToday: true, isOccurrenceSuppressed: (k) => fired.has(k),
  });
  expect(afterFired).toEqual([]);

  // On a regular non-fasting day (fastingBrokenToday false), past doses stay dropped.
  expect(buildMedicationAlarmEntries({ ...common, isFastingToday: false, fastingBrokenToday: false })).toEqual([]);
});
