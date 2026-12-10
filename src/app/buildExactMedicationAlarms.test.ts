import { describe, expect, it, vi } from 'vitest';
import type { MedicationItem } from '../types/dayrhythm';
import { buildExactAlarms, type BuildExactAlarmsInput } from './buildExactAlarms';
import { input, plan } from './exactAlarmTestFixtures';

vi.mock('../engines/trueClock', () => ({ trueNowMs: () => Date.UTC(2026, 0, 1) }));

describe('buildExactAlarms — medications', () => {
  const med = (over: Partial<MedicationItem> = {}): MedicationItem => ({
    id: 'm', name: 'دواء', time24: '08:00', times24: ['08:00'], doseNote: '', takenDateKey: '', calendarEventId: '', ...over,
  });
  const medAlarms = (medications: MedicationItem[], over: Partial<BuildExactAlarmsInput> = {}) =>
    buildExactAlarms(input({ habits: [], liveBlocks: [], sunlightSessions: [], medications, ...over })).filter((a) => a.kind === 'medication');

  it('never drops a dose inside sleep: it vibrates only, while daytime doses ring', () => {
    const alarms = medAlarms([med({ times24: ['02:00', '08:00', '23:30'] })]);
    expect(alarms.map((a) => [a.doseTime24, Boolean(a.muted)])).toEqual([['02:00', true], ['08:00', false], ['23:30', true]]);
  });

  it('a sleep dose rings normally after the user overrides the sleep silence', () => {
    expect(medAlarms([med({ times24: ['02:00'] })], { sanctuaryOverrideUntilMs: Date.UTC(2026, 0, 2) })[0].muted).toBeUndefined();
  });

  it("a Suhoor dose rings aloud even when tonight's wake time is later than it", () => {
    const fasting = { ...plan, isFastingToday: true, dayStartMin: 180, todaySuhoorStartMin: 180, wakeMin: 300 };
    const [a] = medAlarms([med({ fastingPolicy: 'before-fajr' })], { dailyRhythmPlan: fasting });
    expect(a.triggerAtMs).toBe(Date.UTC(2026, 0, 1, 4, 15));
    expect(a.muted).toBeUndefined();
  });

  it('iftar rings after the Maghrib window; colliding doses get unique ids', () => {
    const fasting = { ...plan, isFastingToday: true, dayStartMin: 180, todaySuhoorStartMin: 180 };
    const alarms = medAlarms([med({ times24: ['13:00', '15:00'], fastingPolicy: 'after-maghrib' })], { dailyRhythmPlan: fasting });
    expect(alarms.map((a) => a.triggerAtMs)).toEqual([Date.UTC(2026, 0, 1, 18, 25), Date.UTC(2026, 0, 1, 18, 25)]);
    expect(alarms.map((a) => a.id)).toEqual(['med_2026-01-01_m_18:25_13:00', 'med_2026-01-01_m_18:25_15:00']);
    expect(new Set(alarms.map((a) => a.occurrenceKey)).size).toBe(2);
    expect(alarms.map((a) => a.doseTime24)).toEqual(['13:00', '15:00']);
  });

  it('follows the shared active rule: course end and travel pause', () => {
    expect(medAlarms([med({ courseEndDate: '2025-12-31', courseEndSource: 'gemini' })])).toEqual([]);
    expect(medAlarms([med({ courseEndDate: '2025-12-31', remainingDoses: 5 })])).toHaveLength(1);
    const travelState = { active: true, deferredMedIds: ['m'] } as BuildExactAlarmsInput['travelState'];
    expect(medAlarms([med()], { travelState })).toEqual([]);
    expect(medAlarms([med()], { travelState: { ...travelState, returnDate: '2026-01-01' } })).toHaveLength(1);
  });

  it("a dose logged to yesterday after midnight leaves today's alarm in place", () => {
    const late = med({ time24: '23:00', times24: ['23:00'], doseLog: { '2025-12-31': ['23:00'] } });
    const [a] = medAlarms([late]);
    expect(a.occurrenceKey).toBe('med_m_2026-01-01_1380');
    expect(medAlarms([{ ...late, doseLog: { '2026-01-01': ['23:00'] } }])).toEqual([]);
  });
});
