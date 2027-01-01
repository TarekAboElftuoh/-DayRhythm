/** Failing-first tests for Track 2 Habits: Decisions #9, #10 (habit tick), #13 (assistant parity), and dead field cleanup. */
import { describe, expect, it } from 'vitest';
import { isHabitCadenceDue } from '../../rhythm/habitSchedule';
import { habitManualTickDate } from '../../rhythm/habitOccurrenceDate';
import { buildHabitPayload, formFieldsFromHabit } from '../../../components/dashboard/habitForm/habitPayload';
import { applyHabitActions } from '../../../app/applyHabitActions';
import { buildChatTools } from '../../../ai/registry';
import { sanitizeDynamicHabit } from '../../../firebase/sanitizeHabit';
import { recordHabitCompletion } from '../../rhythm/habitPause';
import type { DynamicHabit } from '../../../types/dayrhythm';

const mkHabit = (patch: Partial<DynamicHabit> = {}): DynamicHabit => ({
  id: 'h1',
  title: '📖 قراءة',
  status: 'active',
  anchor: 'after-isha',
  durationMin: 30,
  completedDates: [],
  ...patch,
});

describe('Decision #9: biweekly week start aligned to Saturday for new habits without shifting saved ones', () => {
  it('groups Saturday and Sunday into the SAME week for new biweekly habits (biweeklyWeekStart: 6)', () => {
    // 2026-04-11 = Saturday (6), 2026-04-12 = Sunday (0), 2026-04-18 = next Saturday (6)
    const payload = buildHabitPayload({
      ...formFieldsFromHabit(mkHabit(), '2026-04-11'),
      cadence: 'biweekly',
      daysOfWeek: [6, 0], // Saturday + Sunday
      biweeklyStartIso: '2026-04-11',
    });
    expect(payload.biweeklyWeekStart).toBe(6);
    const habit = sanitizeDynamicHabit({ ...mkHabit(), ...payload });
    expect(isHabitCadenceDue(habit, '2026-04-11', 6)).toBe(true);  // Sat week 0 -> ON
    expect(isHabitCadenceDue(habit, '2026-04-12', 0)).toBe(true);  // Sun week 0 (same Sat-Fri week!) -> ON
    expect(isHabitCadenceDue(habit, '2026-04-18', 6)).toBe(false); // Sat week 1 -> OFF
    expect(isHabitCadenceDue(habit, '2026-04-19', 0)).toBe(false); // Sun week 1 -> OFF
    expect(isHabitCadenceDue(habit, '2026-04-25', 6)).toBe(true);  // Sat week 2 -> ON
  });

  it('preserves Sunday week start for already-saved legacy biweekly habits without biweeklyWeekStart', () => {
    const legacy = mkHabit({ cadence: 'biweekly', daysOfWeek: [6, 0], biweeklyStartIso: '2026-04-11' });
    // Legacy Sunday-start: Sat 2026-04-11 is end of week 0, Sun 2026-04-12 starts week 1 (OFF).
    expect(isHabitCadenceDue(legacy, '2026-04-11', 6)).toBe(true);
    expect(isHabitCadenceDue(legacy, '2026-04-12', 0)).toBe(false);
  });
});

describe('Decision #10: post-midnight manual habit tick counts for yesterday until wake-up', () => {
  it('credits yesterday when ticked before wake-up and yesterday was due & incomplete', () => {
    const habit = mkHabit({ cadence: 'daily' });
    expect(habitManualTickDate(habit, '2026-04-11', 90, 300)).toBe('2026-04-10'); // 01:30 < 05:00 wake
  });

  it('credits today once wake-up time has arrived or yesterday is already completed', () => {
    const habit = mkHabit({ cadence: 'daily' });
    expect(habitManualTickDate(habit, '2026-04-11', 300, 300)).toBe('2026-04-11');
    const doneYesterday = mkHabit({ cadence: 'daily', completedDates: ['2026-04-10'] });
    expect(habitManualTickDate(doneYesterday, '2026-04-11', 90, 300)).toBe('2026-04-11');
  });
});

describe('Decision #13: assistant habit tool parity (biweekly, interval, fixed time, reminder-only)', () => {
  it('exposes cadence, intervalDays, fixedTime24, and reminderOnly in propose_habit_actions schema', () => {
    const decl = buildChatTools()[0].functionDeclarations.find((d) => d.name === 'propose_habit_actions');
    const props = (decl?.parameters as { properties: { habitActions: { items: { properties: Record<string, unknown> } } } })
      .properties.habitActions.items.properties;
    expect(props).toHaveProperty('cadence');
    expect(props).toHaveProperty('intervalDays');
    expect(props).toHaveProperty('fixedTime24');
    expect(props).toHaveProperty('reminderOnly');
  });

  it('creates biweekly (Saturday-start), interval, fixedTime24, and reminderOnly habits via applyHabitActions', () => {
    const res = applyHabitActions([], [
      { operation: 'add', title: 'تنظيف', cadence: 'biweekly', daysOfWeek: [6, 0] },
      { operation: 'add', title: 'حلاقة', intervalDays: 5 },
      { operation: 'add', title: 'اتصال', fixedTime24: '20:30', reminderOnly: true },
    ], '2026-04-11');
    expect(res.results).toHaveLength(3);
    expect(res.next[0]).toMatchObject({ cadence: 'biweekly', biweeklyWeekStart: 6, biweeklyStartIso: '2026-04-11' });
    expect(res.next[1]).toMatchObject({ cadence: 'monthly', intervalDays: 5, intervalStartIso: '2026-04-11' });
    expect(res.next[2]).toMatchObject({ fixedTime24: '20:30', reminderOnly: true });
  });
});

describe('Dead habit fields removed cleanly without breaking legacy JSON parsing', () => {
  it('strips legacy allowOverlapWith and stored consistency30Day on sanitize and completion', () => {
    const legacyRaw = {
      ...mkHabit(),
      allowOverlapWith: ['h2'],
      consistency30Day: { windowEndDate: '2026-04-10', completedDays: 5, dueDays: 10 },
    };
    const clean = sanitizeDynamicHabit(legacyRaw);
    expect('allowOverlapWith' in clean).toBe(false);
    expect('consistency30Day' in clean).toBe(false);
    const completed = recordHabitCompletion(clean, '2026-04-10', '2026-04-10', true);
    expect('consistency30Day' in completed).toBe(false);
  });
});
