// @vitest-environment happy-dom
/** Two devices, 48 hours apart and offline: whichever syncs first, both end with the same, complete data. */
import { describe, expect, it } from 'vitest';
import type { DynamicHabit, HydrationDayLog } from '../../../types/dayrhythm';
import { mergeHabitLists, stampHabitChanges } from '../../../utils/habitMerge';
import { mergeHydrationHistory } from '../../../engines/hydration/hydrationRemoteDays';
import { emptyHydrationDay, addDaysIso, dayCupIds, withCupIds } from '../../../engines/hydration/hydrationDays';
import { sanitizeDynamicHabit } from '../../../firebase/habitSanitizers';
import { load, recordSettingsEdit, noteKnownSettings, overlaySettingsOutbox } from '../../../app/settingsOutbox';

const HOUR = 3_600_000;
const T0 = Date.parse('2026-03-01T08:00:00Z');

describe('habits', () => {
  const habit = (id: string, over: Partial<DynamicHabit> = {}) =>
    sanitizeDynamicHabit({ id, title: id, completedDates: [], ...over });
  const base = [habit('h1'), habit('h2')];
  const phone = stampHabitChanges(base, [
    { ...base[0], completedDates: ['2026-03-01'] }, base[1], habit('phone-new'),
  ], T0 + HOUR);
  const pc = stampHabitChanges(base, [
    { ...base[0], completedDates: ['2026-03-02'] }, { ...base[1], title: 'renamed on PC' }, habit('pc-new'),
  ], T0 + 40 * HOUR);
  const view = (list: DynamicHabit[]) => list
    .map((h) => `${h.id}:${h.title}:${[...h.completedDates].sort().join(',')}`).sort();

  it('merge in either order to the same union', () => {
    const phoneFirst = mergeHabitLists(phone, pc, true, []).next;
    const pcFirst = mergeHabitLists(pc, phone, false, []).next;
    expect(view(phoneFirst)).toEqual(view(pcFirst));
    expect(view(phoneFirst)).toEqual([
      'h1:h1:2026-03-01,2026-03-02', 'h2:renamed on PC:', 'pc-new:pc-new:', 'phone-new:phone-new:',
    ]);
    expect(view(mergeHabitLists(phoneFirst, pc, true, []).next)).toEqual(view(phoneFirst));
  });

  it('a delete on one device is not undone by the other device\'s stale copy', () => {
    const merged = mergeHabitLists(pc, base, false, ['h1']).next;
    expect(merged.map((h) => h.id)).not.toContain('h1');
  });
});

describe('water across two missed days', () => {
  const week = (lastKey: string, cups: Record<string, string[]>): HydrationDayLog[] =>
    Array.from({ length: 7 }, (_, i) => {
      const key = addDaysIso(lastKey, i - 6);
      return withCupIds(emptyHydrationDay(key, key, 8), cups[key] ?? []);
    });
  const phone = week('2026-03-03', { '2026-03-01': ['a', 'b'], '2026-03-03': ['c'] });
  const pc = week('2026-03-02', { '2026-03-01': ['a', '', 'd'], '2026-03-02': ['e'] });

  it('keeps every cup from both devices and repeating the merge adds none', () => {
    const merged = mergeHydrationHistory(phone, pc);
    const cups = (days: HydrationDayLog[]) => days.flatMap((d) => dayCupIds(d).filter(Boolean)).sort();
    expect(cups(merged)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(cups(mergeHydrationHistory(merged, pc))).toEqual(cups(merged));
    expect(cups(mergeHydrationHistory(merged, phone))).toEqual(cups(merged));
  });
});

describe('pending settings edits after 48 hours offline', () => {
  const uid = 'u48';
  const rule = (id: string, ruleText: string) => ({ id, category: 'general' as const, ruleText, source: 'user' as const });
  const rules = (list: unknown) => (list as Array<{ ruleText: string }>).map((m) => m.ruleText).sort();

  it('adds, edits and deletes on both sides without dropping the other device\'s work', () => {
    localStorage.clear();
    const start = [rule('m1', 'one'), rule('m2', 'two'), rule('m3', 'three')];
    noteKnownSettings(uid, { memories: start });
    // This device: deletes m1, edits m2, adds p.
    recordSettingsEdit(uid, { memories: [rule('m2', 'two mine'), rule('m3', 'three'), rule('p', 'phone')] }, T0);
    // Other device, 47 hours later: edits m3, adds q, still holds m1.
    const cloud = {
      memories: [rule('m1', 'one'), rule('m2', 'two'), rule('m3', 'three theirs'), rule('q', 'pc')],
      updatedAtMs: T0 + 47 * HOUR,
    };
    const first = overlaySettingsOutbox(uid, cloud).data;
    expect(rules(first.memories)).toEqual(['pc', 'phone', 'three theirs', 'two mine']);
    expect(rules(overlaySettingsOutbox(uid, first).data.memories)).toEqual(rules(first.memories));
    expect(load(uid).edits.memories?.m1?.value).toBeNull();
  });
});
