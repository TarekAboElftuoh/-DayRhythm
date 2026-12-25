import { expect, it } from 'vitest';
import { plan, prayers, profile } from './magnetFixtures.test-helpers';
import { input } from '../../app/exactAlarmTestFixtures';
import { buildNativeMedRules } from '../../app/exactAlarms/nativeMedRules';
import type { MedicationItem } from '../../types/dayrhythm';
import { buildMedicationAlarmEntries } from './nativeAlarms';
import { buildMedDayContext } from './medDayContext';

const iso = '2026-01-02';
const takenAtMs = Date.parse('2026-01-01T23:00Z');
const med: MedicationItem = {
  id: 'm_1', name: 'dose', time24: '08:00', times24: ['08:00', '14:00'],
  doseNote: '', takenDateKey: '', calendarEventId: '', minimumDoseIntervalMinutes: 360,
  doseLedger: { '2026-01-01|14:00': { dateKey: '2026-01-01', doseKey: '14:00', takenAtMs } },
  doseAnchors: { '08:00': { ref: 'fajr', edge: 'after', offsetMin: 5 } },
};
const config = input({ lifeProfile: profile, medications: [med], tomorrow: { iso, prayers, plan } });

function alarms(offsetMin: number, todayIso = iso) {
  const ctx = buildMedDayContext({ dateIso: todayIso, prayers, plan, profile: config.lifeProfile, isFasting: false });
  return buildMedicationAlarmEntries({
    ...ctx, todayIso, nowMs: 0, snoozeMinutes: 5, isSilencedAt: () => false,
    msForMinuteToday: (min) => Date.parse(`${todayIso}T00:00Z`) + min * 60_000,
    medications: [{ ...med, doseAnchors: { '08:00': { ref: 'fajr', edge: 'after', offsetMin } } }],
  });
}

it('keeps the original slot across prayer recalculation and distinguishes sibling doses and dates', () => {
  const [first, other] = alarms(5);
  const [later] = alarms(25);
  expect(later.triggerAtMs).toBeGreaterThan(first.triggerAtMs);
  expect(later.id).toBe(first.id);
  expect(later.occurrenceKey).toBe(first.occurrenceKey);
  expect(other.occurrenceKey).not.toBe(first.occurrenceKey);
  expect(alarms(5, '2026-01-03')[0].occurrenceKey).not.toBe(first.occurrenceKey);
});

it('serializes the same rule key, interval and ledger safety floor without copying history', () => {
  const [rule] = JSON.parse(buildNativeMedRules(config, [])!).meds;
  expect(rule).toMatchObject({ minimumDoseIntervalMinutes: 360, earliestSafeDoseAtMs: takenAtMs + 360 * 60_000 });
  expect(rule).not.toHaveProperty('doseLedger');
  expect(rule.doses[0].key.replace('{date}', iso)).toBe(alarms(25)[0].occurrenceKey);
  expect(rule.fastDoses[0].key).toBe(rule.doses[0].key);
});
