import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HydrationDayLog } from '../../types/dayrhythm';
import { rollOverHydrationHistoryIfNeeded, syncTodayHydration } from '../../utils/appHelpers/hydration';
import { addCupToDay, resizeDayToTarget, toggleCupInDay, withCupIds } from './hydrationDays';
import { mergeHydrationTodaySlots } from './hydrationSlotMerge';
import { applyRemoteHydration, mergeRemoteDay } from './hydrationRemoteDays';

vi.mock('../../firebase', () => ({}));
vi.mock('../../hooks/useMedications', () => ({ MEDS_STORAGE_KEY: 'meds' }));
vi.mock('../../services/apiClient', () => ({
  clearGeminiClientCache: () => undefined,
  sanitizePersistedChats: (x: unknown) => x,
}));

const TZ = 'UTC';
const TODAY = '2026-11-29';
const LABELS = ['1', '2', '3', '4', '5', '6', 'اليوم'];

const day = (dateKey: string, cups: number, target: number): HydrationDayLog => ({
  dateKey,
  labelAr: 'يوم',
  cupsLogged: cups,
  targetCups: target,
  slots: Array.from({ length: Math.max(cups, target) }, (_, i) => i < cups),
  slotOpIds: Array.from({ length: Math.max(cups, target) }, (_, i) => (i < cups ? `w_${i}` : '')),
});
const week = (cups = 12, target = 12) =>
  Array.from({ length: 7 }, (_, i) => day(`2026-11-${23 + i}`, cups, target));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
});
afterEach(() => vi.useRealTimers());

describe('logged cups are never dropped', () => {
  it('11 of 12 becomes 11 of 9 when the target lowers', () => {
    const out = resizeDayToTarget(day(TODAY, 11, 12), 9);
    expect([out.cupsLogged, out.targetCups, out.slots.length]).toEqual([11, 9, 11]);
    expect(resizeDayToTarget(out, 9)).toBe(out);
  });

  it('only today takes the new target; old days stay 12/12', () => {
    const out = syncTodayHydration(week(), 9, TZ);
    expect(out.slice(0, 6).every((d) => d.cupsLogged === 12 && d.targetCups === 12)).toBe(true);
    expect([out[6].cupsLogged, out[6].targetCups]).toEqual([12, 9]);
    expect(syncTodayHydration(out, 9, TZ)).toBe(out);
  });

  it('a remote lower target is ignored and its cups are unioned', () => {
    const merged = mergeHydrationTodaySlots(
      { dateKey: TODAY, targetCups: 9, cupsLogged: 9, slotOpIds: Array.from({ length: 9 }, (_, i) => `a${i}`) },
      { dateKey: TODAY, targetCups: 5, cupsLogged: 2, slotOpIds: ['b0', 'b1'] }
    );
    expect([merged.targetCups, merged.cupsLogged]).toEqual([9, 11]);
  });

  it('positional placeholder ids are not counted twice', () => {
    const merged = mergeHydrationTodaySlots(
      { dateKey: TODAY, targetCups: 8, cupsLogged: 2, slotOpIds: ['loc_s0', 'loc_s1'] },
      { dateKey: TODAY, targetCups: 8, cupsLogged: 2, slotOpIds: ['init_s0', 'init_s1'] }
    );
    expect(merged.cupsLogged).toBe(2);
  });
});

describe('dates', () => {
  it('a backwards date keeps today and its cups', () => {
    const history = week();
    history[6] = day('2026-11-30', 4, 12);
    const out = rollOverHydrationHistoryIfNeeded(history, 9, TZ);
    expect(out).toBe(history);
    expect(syncTodayHydration(history, 9, TZ)).toBe(history);
  });

  it('an older remote snapshot never replaces a newer day', () => {
    const merged = mergeHydrationTodaySlots(
      { dateKey: TODAY, targetCups: 8, cupsLogged: 1, slotOpIds: ['new'] },
      { dateKey: '2026-11-28', targetCups: 8, cupsLogged: 5 }
    );
    expect([merged.dateKey, merged.cupsLogged]).toEqual([TODAY, 1]);
  });

  it('old saved data (day-N keys, no ids) loads with real dates', () => {
    const legacy = Array.from({ length: 7 }, (_, i) => ({
      dateKey: i === 6 ? TODAY : `day-${i}`,
      labelAr: 'يوم',
      cupsLogged: i,
      targetCups: 8,
      slots: Array.from({ length: 8 }, (_, s) => s < i),
    }));
    const out = rollOverHydrationHistoryIfNeeded(legacy, 8, TZ);
    expect(out.map((d) => d.dateKey)).toEqual(week().map((d) => d.dateKey));
    expect(out.map((d) => d.cupsLogged)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});

describe('nothing changed means nothing saved', () => {
  it('a repeated or removed cup id is a no-op', () => {
    const once = addCupToDay(day(TODAY, 0, 8), 'w_a');
    expect(addCupToDay(once, 'w_a')).toBe(once);
    const undone = toggleCupInDay(once, 0, 'unused');
    expect(undone.cupsLogged).toBe(0);
    expect(addCupToDay(undone, 'w_a')).toBe(undone);
  });

  it('a cup on a full strip is appended', () => {
    expect(addCupToDay(day(TODAY, 8, 8), 'w_extra').cupsLogged).toBe(9);
  });

  it('a tapped cup #9 stays at index 8 on both devices', () => {
    const empty = day(TODAY, 0, 13);
    const tapped = addCupToDay(empty, 'w_nine', 8);
    expect([tapped.slotOpIds?.[8], tapped.slots[0], tapped.cupsLogged]).toEqual(['w_nine', false, 1]);
    const merged = mergeHydrationTodaySlots(empty, tapped);
    expect([merged.slotOpIds?.[8], merged.slots[0], merged.cupsLogged]).toEqual(['w_nine', false, 1]);
    expect(addCupToDay(tapped, 'w_taken', 8).slotOpIds?.[0]).toBe('w_taken');
  });

  it('an echo of our own cups returns the same objects', () => {
    const history = week(3, 8);
    const today = history[6];
    expect(mergeRemoteDay(today, { cupsLogged: 3, slotOpIds: today.slotOpIds, updatedAtMs: 99 })).toBe(today);
    const echo = {
      dateKey: TODAY,
      targetCups: 5,
      cupsLogged: 3,
      weeklyCounts: [3, 3, 3, 3, 3, 3, 3],
      slotOpIds: today.slotOpIds,
      updatedAtMs: 99,
    };
    expect(applyRemoteHydration(history, echo, TODAY, history.map((d) => d.labelAr))).toBe(history);
  });

  it('remote weekly counts keep each past target and never remove cups', () => {
    const out = applyRemoteHydration(
      week(),
      { dateKey: TODAY, targetCups: 9, cupsLogged: 0, weeklyCounts: [0, 0, 0, 0, 0, 0, 0], updatedAtMs: 0 },
      TODAY,
      LABELS
    );
    expect(out.map((d) => [d.cupsLogged, d.targetCups])).toEqual(week().map(() => [12, 12]));
  });
});

describe('cross-device slot reconciliation', () => {
  const remoteOf = (d: HydrationDayLog) => ({ cupsLogged: d.cupsLogged, slotOpIds: d.slotOpIds, updatedAtMs: 5 });
  const ids = (d: HydrationDayLog) => d.slotOpIds ?? [];
  const both = (a: HydrationDayLog, b: HydrationDayLog) =>
    [ids(mergeRemoteDay(a, remoteOf(b))), ids(mergeRemoteDay(b, remoteOf(a)))];

  it('T4: the same cup at two positions lands on one slot, merged in either direction', () => {
    const empty = day(TODAY, 0, 8);
    const [fromA, fromB] = both(addCupToDay(empty, 'X', 0), addCupToDay(empty, 'X', 6));
    expect(fromA).toEqual(fromB);
    expect(fromA.indexOf('X')).toBe(0);
    const [g1, g2] = both(addCupToDay(empty, 'w_t_pc01_6', 0), addCupToDay(empty, 'w_t_pc01_6', 3));
    expect([g1.indexOf('w_t_pc01_6'), g2.indexOf('w_t_pc01_6')]).toEqual([6, 6]);
  });

  it('T5: a swapped pair heals to one layout; seeded fuzz converges after one exchange', () => {
    const pc = withCupIds(day(TODAY, 0, 8), ['W', '', '', '', '', '', 'w_n_pc01_6']);
    const mobile = withCupIds(day(TODAY, 0, 8), ['w_n_pc01_6', '', '', '', '', '', 'W']);
    const want = ['W', '', '', '', '', '', 'w_n_pc01_6', ''];
    expect(both(pc, mobile)).toEqual([want, want]);

    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed % n; };
    for (let run = 0; run < 300; run++) {
      const cups = ['a', 'b_x_1', 'w_t_c_4', 'w_occ_water_3_2026-11-29_1', 'e'].slice(0, 2 + rnd(4));
      const layout = () => {
        const out = Array.from({ length: 8 }, () => '');
        cups.forEach((c) => { let k = rnd(8); while (out[k]) k = (k + 1) % 8; out[k] = c; });
        return withCupIds(day(TODAY, 0, 8), out);
      };
      const [x, y] = both(layout(), layout());
      expect(x).toEqual(y);
      expect(x.filter(Boolean).length).toBe(cups.length);
    }
  });
  it('T6: a count-only placeholder (old build sent no positions) never ghosts cup 1 beside the real cup 7', () => {
    const real = addCupToDay(day(TODAY, 0, 8), 'w_t_pc01_6', 6);
    const ghost = addCupToDay(day(TODAY, 0, 8), 'legacy_s0', 0);
    const [fromReal, fromGhost] = both(real, ghost);
    expect(fromReal).toEqual(fromGhost);
    expect(fromGhost.filter(Boolean)).toEqual(['w_t_pc01_6']);
    expect(fromGhost.indexOf('w_t_pc01_6')).toBe(6);
  });
});
