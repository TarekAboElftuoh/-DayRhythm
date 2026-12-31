/** Two devices editing tasks, medication doses across midnight, habits under a pause. */
import { describe, expect, it } from 'vitest';
import { applySpircTaskDelta, mergeBackupTasks } from '../../../components/dashboard/dayTaskLww';
import { applyRemoveList, applyRenameList, insertTask, stampTask, toSpircPayload } from '../../../components/dashboard/dayTaskModel';
import { applyDose, applyRefill } from '../../../hooks/medications/doseMath';
import { habitDayState, recordHabitCompletion } from '../../rhythm/habitPause';
import { sanitizeDynamicHabit } from '../../../firebase/habitSanitizers';
import { addDaysIso } from '../../hydration/hydrationDays';
import type { DayTask, MedicationItem } from '../../../types/dayrhythm';
import { seeded, task } from './fixtures.test-helpers';

const NOW = 10_000;

describe('conflicting task edits', () => {
  it('converges in either delivery order over random edit chains', () => {
    const rnd = seeded(11);
    let now = NOW;
    const frames: DayTask[] = [];
    const base = Array.from({ length: 4 }, (_, i) => task(`t${i}`));
    for (const device of [0, 1]) {
      let mine = [...base];
      for (let i = 0; i < 40; i++) {
        const t = mine[Math.floor(rnd() * mine.length)];
        const edit = [{ title: `n${device}-${i}` }, { completed: !t.completed }, { deleted: !t.deleted }, { listId: 'شغل' }][Math.floor(rnd() * 4)] as Partial<DayTask>;
        const next = stampTask(t, { ...t, ...edit }, (now += 3));
        mine = insertTask(mine, next);
        frames.push(next);
      }
    }
    const apply = (list: DayTask[]) => list.reduce((all, f) =>
      applySpircTaskDelta(all, f.id, toSpircPayload(f), Boolean(f.deleted), NOW) ?? all, base);
    // A tombstone's other fields are never shown, so only its identity and clock must agree.
    const byId = (all: DayTask[]) => [...all].sort((a, b) => a.id.localeCompare(b.id))
      .map((t) => (t.deleted ? [t.id, t.updatedAtMs] : toSpircPayload(t)));
    expect(byId(apply(frames))).toEqual(byId(apply([...frames].reverse())));
  });

  it('a stale backup never revives a deleted task', () => {
    const live = task('a', { updatedAtMs: 5 });
    const gone: DayTask = { ...live, deleted: true, updatedAtMs: 9 };
    expect(mergeBackupTasks([gone], [live], [], []).mergedCount).toBe(0);
  });

  it('the عام list cannot be renamed, removed or duplicated', () => {
    expect(applyRenameList(['شغل'], [], 'عام', 'x')).toBeNull();
    expect(applyRenameList(['شغل'], [], 'شغل', ' عام ')).toBeNull();
    expect(applyRemoveList(['شغل'], [], 'عام')).toBeNull();
  });
});

describe('medication doses over several days', () => {
  const med = {
    id: 'm', name: 'm', time24: '23:55', times24: ['00:05', '12:00', '23:55'], remainingDoses: 4, totalDoses: 30, takenDates: [],
  } as unknown as MedicationItem;

  it('stock never goes negative and take then undo is neutral', () => {
    let m = med;
    for (let i = 0; i < 4; i++) {
      const dateIso = addDaysIso('2026-03-01', i);
      for (const doseKey of ['00:05', '12:00', '23:55']) {
        const change = { dateIso, todayIso: dateIso, doseKey, takenAtMs: NOW + i };
        const taken = applyDose(m, { ...change, action: 'take' });
        expect(applyDose(taken, { ...change, action: 'undo' }).remainingDoses).toBe(m.remainingDoses);
        expect(applyDose(taken, { ...change, action: 'take' })).toBe(taken);
        expect(taken.remainingDoses).toBeGreaterThanOrEqual(0);
        m = taken;
      }
    }
    expect(m.remainingDoses).toBe(0);
    expect(applyRefill(m, 30, 'add').remainingDoses).toBe(30);
  });
});

describe('habits under a travel pause', () => {
  it('records nothing and counts nothing as missed while paused', () => {
    const habit = sanitizeDynamicHabit({ id: 'h', title: 'h', status: 'active', anchor: 'duha', durationMin: 10, completedDates: [] });
    const pause = { kind: 'travel' as const, startDate: '2026-03-02', endDate: '2026-03-06' };
    for (let i = 0; i < 5; i++) {
      const date = addDaysIso('2026-03-02', i);
      expect(recordHabitCompletion(habit, date, date, true, pause)).toBe(habit);
      expect(habitDayState(habit, date, '2026-03-08', pause)).toBe('skipped');
    }
    expect(habitDayState(habit, '2026-03-07', '2026-03-08', pause)).toBe('missed');
  });
});
