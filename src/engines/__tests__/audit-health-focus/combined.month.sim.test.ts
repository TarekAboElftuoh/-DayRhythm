/** Water, medication, habit and focus together for 30 days, across both Egyptian clock changes. */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildExactAlarms } from '../../../app/buildExactAlarms';
import { input } from '../../../app/exactAlarmTestFixtures';
import { habitDatesFromAlert } from '../../rhythm/habitOccurrenceDate';
import { recordHabitCompletion } from '../../rhythm/habitPause';
import { applyDose, applyRefill } from '../../../hooks/medications/doseMath';
import { isDoseTakenOn } from '../../rhythm/medDayContext';
import { computeEarliestSafeDoseAtMs, isDoseBeforeEarliestSafe } from '../../rhythm/medicationSafety';
import { addCupToDay, addDaysIso, emptyHydrationDay, waterAlertOpId, waterSlotFromKey } from '../../hydration/hydrationDays';
import { getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../../prayerEngine';
import { resolvePrayerWindows } from '../../prayer/prayerWindows';
import { startFocusPomodoro } from '../../focus/focusSession';
import { livePomodoroRemaining } from '../../focus/pomodoroClock';
import { settleExpiredPomodoro } from '../../focus/pomodoroExpiry';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import type { DynamicHabit, MedicationItem, PomodoroState } from '../../../types/dayrhythm';
import { dayOf, seeded, TZ } from '../simulation/fixtures.test-helpers';

const MIN = 60_000;
const IDLE: PomodoroState = {
  phase: 'focus', presetMinutes: 25, remainingSeconds: 1500, totalSeconds: 1500,
  isRunning: false, completedCycles: 0, focusSession: null, endsAtMs: null,
};

beforeEach(() => {
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) };
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('sessionStorage', storage);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { localStorage: storage, sessionStorage: storage }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('a month of everything at once', () => {
  let overlaps = 0;
  afterAll(() => expect(overlaps, 'some alarms must share a minute').toBeGreaterThan(0));

  it.each([
    ['spring clock change', '2026-04-10', {}],
    ['autumn clock change', '2026-10-15', { fastingDays: [1, 4] }],
    ['Ramadan', '2027-02-05', {}],
    ['evening shift', '2026-07-01', { workEnabled: true, workStart24: '16:00', workEnd24: '00:30', workDays: [0, 1, 2, 3, 4, 5, 6] }],
  ])('%s', (_name, startIso, profilePatch) => {
    const rnd = seeded(startIso.length + startIso.charCodeAt(6));
    let med = {
      id: 'm', name: 'm', time24: '07:00', times24: ['07:00', '15:00', '23:00'], remainingDoses: 40, totalDoses: 40, takenDates: [],
      minimumDoseIntervalMinutes: 360, createdDate: startIso, doseNote: '', takenDateKey: '', calendarEventId: '',
    } as unknown as MedicationItem;
    let habit = { id: 'h', title: '📖 h', status: 'active', cadence: 'daily', anchor: 'after-asr', durationMin: 10,
      magnet: { period: 'asr', edge: 'after' }, completedDates: [] } as unknown as DynamicHabit;
    let focus = IDLE;
    let simultaneous = 0;
    let stock = 40, focusDone = 0, early = 0, cups = 0;

    for (let d = 0; d < 30; d++) {
      const iso = addDaysIso(startIso, d);
      const { plan, prayers, profile, weekday } = dayOf(iso, profilePatch);
      let water = emptyHydrationDay(iso, 'x', plan.hydrationSlots.length);
      const dayStart = zonedMinuteToEpochMs(iso, 0, TZ);
      vi.useFakeTimers({ toFake: ['Date'], now: dayStart });
      const build = () => buildExactAlarms({
        ...input({ activeTimeZone: TZ, todayCairoIso: iso, lifeProfile: { ...profile, enableWakeAlarm: false }, dailyRhythmPlan: plan, prayers }),
        liveBlocks: [], sunlightSessions: [], waterRemindersEnabled: true, hydrationToday: water, medications: [med], habits: [habit],
      } as Parameters<typeof buildExactAlarms>[0]).filter((a) => ['water', 'medication', 'habit'].includes(a.kind));

      const seen = new Set<string>();
      let alarms = build();
      expect(new Set(alarms.map((a) => a.id)).size, iso).toBe(alarms.length);
      expect(alarms.filter((a) => a.kind === 'medication').length, iso).toBe(3);
      while (alarms.length > 0) {
        const now = Math.min(...alarms.map((x) => x.triggerAtMs));
        // Everything due on this minute rings together, before the list is built again.
        const together = alarms.filter((x) => x.triggerAtMs === now);
        if (together.length > 1) simultaneous++;
        for (const a of together) {
          const key = a.occurrenceKey ?? a.id;
          const at = `${iso} ${a.id}`;
          expect(seen.has(key), at).toBe(false);
          seen.add(key);
          vi.setSystemTime(now);
          expect(getDateIsoInTimeZone(TZ, new Date(now)), at).toBe(iso);
          const minute = getNowMinutesInTimeZone(TZ, new Date(now));

          const live = focus.isRunning ? focus.endsAtMs! : Infinity;
          if (live <= now) {
            const res = settleExpiredPomodoro(focus, live, now);
            expect(res.next.focusSession?.elapsedMinutes, at).toBe(25);
            focusDone++;
            focus = { ...res.next, isRunning: false, phase: 'focus', endsAtMs: null };
            expect(focus.completedCycles, at).toBe(focusDone);
          } else if (!focus.isRunning) {
            focus = startFocusPomodoro(focus, { title: 'f', plannedMinutes: 25, nowMs: now });
            expect(livePomodoroRemaining(focus, now), at).toBe(1500);
          }

          const roll = rnd();
          if (a.kind === 'water') {
            const fajr = prayers.find((p) => p.id === 'fajr')!.adhanMinutes;
            const maghrib = prayers.find((p) => p.id === 'maghrib')!.adhanMinutes;
            if (plan.isFastingToday) expect(minute < fajr || minute >= maghrib, at).toBe(true);
            expect(resolvePrayerWindows(prayers, profile, weekday).some((w) => minute >= w.startMin && minute <= w.endMin), at).toBe(false);
            if (roll < 0.7) {
              const before = water.cupsLogged;
              water = addCupToDay(water, waterAlertOpId(key)!, waterSlotFromKey(key));
              expect(water.cupsLogged, at).toBe(before + 1);
              cups++;
            }
          } else if (a.kind === 'medication') {
            const doseKey = (a as { doseTime24?: string }).doseTime24!;
            const takenAtMs = now + Math.floor(rnd() * 20) * MIN;
            if (roll < 0.8) {
              if (isDoseBeforeEarliestSafe(takenAtMs, computeEarliestSafeDoseAtMs({ med }))) early++;
              med = applyDose(med, { dateIso: iso, todayIso: iso, doseKey, action: 'take', takenAtMs, occurrenceKey: key });
              if (stock > 0) stock--;
            } else if (roll < 0.9) med = applyDose(med, { dateIso: iso, todayIso: iso, doseKey, action: 'skip', takenAtMs });
            expect(med.remainingDoses, at).toBe(stock);
            if (stock === 0) { med = applyRefill(med, 40, 'add'); stock = 40; }
          } else if (roll < 0.8) {
            const dates = habitDatesFromAlert('h', { occurrenceKey: key, alarmId: a.id });
            expect(dates?.creditIso, at).toBe(iso);
            habit = recordHabitCompletion(habit, dates!.creditIso, iso, true);
          }
        }
        alarms = build();
        for (const next of alarms) expect(next.triggerAtMs, iso).toBeGreaterThan(now);
      }
      expect([...seen].some((k) => k.startsWith('habit_h')), iso).toBe(true);
      for (const k of med.times24!) if (isDoseTakenOn(med, iso, k)) expect(med.skippedDoseLog?.[iso]?.includes(k) ?? false).toBe(false);
    }
    expect(habit.completedDates.length).toBeGreaterThan(15);
    expect(cups).toBeGreaterThan(90);
    expect(focusDone).toBeGreaterThan(30);
    overlaps += simultaneous;
    // Fasting pulls daytime doses together, so the interval warning has to appear there and only there.
    const fasts = Object.keys(profilePatch).includes('fastingDays') || startIso.startsWith('2027-02');
    if (!fasts) expect(early).toBe(0);
    else expect(early).toBeGreaterThan(0);
  });
});
