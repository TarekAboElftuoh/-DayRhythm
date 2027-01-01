// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MedicationItem } from '../types/dayrhythm';
import type { AndroidNativeBridge, DayRhythmBridgeWindow } from '../services/nativeBridgeTypes';
import { HOME_LOCATION } from '../engines/prayer/locations';
import { buildExactAlarms } from './buildExactAlarms';
import { buildAlarmHorizon } from './exactAlarms/nextDayAlarms';
import { buildNativeMedRules } from './exactAlarms/nativeMedRules';
import { input } from './exactAlarmTestFixtures';
import { useAlarmSchedulerEffect, type UseAlarmSchedulerEffectParams } from './useAlarmSchedulerEffect';

const med = (over: Partial<MedicationItem> = {}): MedicationItem => ({
  id: 'm1', name: 'Zyrtec', time24: '12:00', times24: ['12:00'], doseNote: 'private note', takenDateKey: '',
  calendarEventId: '', remainingDoses: 9, ...over,
});

const params = (over: Partial<UseAlarmSchedulerEffectParams> = {}): UseAlarmSchedulerEffectParams => ({
  ...input({ medications: [med()] }),
  allDayTasks: [], rolloverMode: 'tray', firebaseUser: null, location: HOME_LOCATION, needsAuth: false, settingsAlarmEpoch: 0,
  clientIdRef: { current: 'c' }, snoozeTimersRef: { current: [] }, closeHabitAlert: () => {},
  lastScheduledAlarmsJsonRef: { current: '' }, lastSyncedCloudAlarmsJsonRef: { current: '' }, ...over,
});

const setBridge = (bridge?: AndroidNativeBridge) => { (window as DayRhythmBridgeWindow).DayRhythmNative = bridge; };
const rulesFor = (over: Partial<UseAlarmSchedulerEffectParams> = {}) => {
  const p = params(over);
  const full = { ...p, ...buildAlarmHorizon(p) };
  return { full, rules: JSON.parse(buildNativeMedRules(full, buildExactAlarms(full))!) };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-01-01T06:00:00Z'));
});
afterEach(() => { cleanup(); setBridge(); vi.useRealTimers(); });

describe('syncMedicationRules', () => {
  it('sends the rules once, before the batch, and again on return to the app', () => {
    const calls: string[] = [];
    const syncMedicationRules = vi.fn(() => { calls.push('rules'); });
    setBridge({ syncMedicationRules, scheduleExactAlarms: () => { calls.push('batch'); } });
    const p = params();
    const { rerender } = renderHook((props: UseAlarmSchedulerEffectParams) => useAlarmSchedulerEffect(props), { initialProps: p });
    expect(calls).toEqual(['rules', 'batch']);
    rerender({ ...p, settingsAlarmEpoch: 1 });
    expect(syncMedicationRules).toHaveBeenCalledTimes(1);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(syncMedicationRules).toHaveBeenCalledTimes(2);
    rerender({ ...p, medications: [med({ times24: ['13:00'] })] });
    expect(syncMedicationRules).toHaveBeenCalledTimes(3);
  });

  it('does nothing on other platforms and still schedules on an older APK', () => {
    expect(() => renderHook(() => useAlarmSchedulerEffect(params()))).not.toThrow();
    const scheduleExactAlarms = vi.fn();
    setBridge({ scheduleExactAlarms });
    renderHook(() => useAlarmSchedulerEffect(params()));
    expect(scheduleExactAlarms).toHaveBeenCalledTimes(1);
  });

  it('a failing rule sync never holds back the batch', () => {
    const scheduleExactAlarms = vi.fn();
    setBridge({ scheduleExactAlarms, syncMedicationRules: () => { throw new Error('bridge'); } });
    renderHook(() => useAlarmSchedulerEffect(params()));
    expect(scheduleExactAlarms).toHaveBeenCalledTimes(1);
  });
});

describe('buildNativeMedRules', () => {
  it('fills in to exactly the ids, keys and texts the page schedules', () => {
    const { full, rules } = rulesFor({ medications: [med({ doseNote: '', remainingDoses: -1, times24: ['08:00', '20:00'] })] });
    const iso = '2026-01-05';
    const page = buildExactAlarms(full).filter((a) => a.kind === 'medication' && a.id.startsWith(`med_${iso}`));
    const fill = (s: string) => s.replace('{date}', iso);
    const day = page[0].triggerAtMs - 8 * 3_600_000;
    expect(page).toHaveLength(2);
    expect(rules.meds[0].doses.map((d: Record<string, string>) => [
      fill(d.id), fill(d.key), d.body, d.doseTime24, rules.meds[0].title,
      day + (Number(d.time.slice(0, 2)) * 60 + Number(d.time.slice(3))) * 60_000,
    ])).toEqual(page.map((a) => [a.id, a.occurrenceKey, a.body, a.doseTime24, a.title, a.triggerAtMs]));
    expect(rules.coveredThrough).toBe('2026-01-08');
  });

  it('moves a noon dose out of the fast and names the fasting dates ahead', () => {
    const base = params().lifeProfile;
    const { rules } = rulesFor({ lifeProfile: { ...base, fastingDays: [1] } });
    const [rule] = rules.meds;
    expect(rule.doses[0].time).toBe('12:00');
    expect(rule.fastDoses[0].time).not.toBe('12:00');
    expect(rules.fastingDates[0]).toBe('2026-01-12');
  });

  it('keeps notes, stock and one-off logs out, and carries days, course and travel pause', () => {
    const { rules } = rulesFor({
      medications: [med({ daysOfWeek: [5], courseEndDate: '2026-03-01', courseEndSource: 'user', skippedDoseLog: { '2026-01-08': ['12:00'] } })],
      travelState: { active: true, deferredMedIds: ['m1'], returnDate: '2026-01-20' } as unknown as UseAlarmSchedulerEffectParams['travelState'],
    });
    expect(JSON.stringify(rules)).not.toContain('private note');
    expect(JSON.stringify(rules)).not.toContain('الرصيد');
    expect(rules.meds[0]).toMatchObject({ active: true, days: [5], end: '2026-03-01', pausedUntil: '2026-01-20' });
    expect(rules.meds[0].doses).toHaveLength(1);
  });
});
