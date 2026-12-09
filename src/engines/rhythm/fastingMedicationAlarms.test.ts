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
