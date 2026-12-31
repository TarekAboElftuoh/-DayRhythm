/** A creative activity holds one slot until that slot ends; it never slides with the clock or lands in the past. */
import { describe, expect, it } from 'vitest';
import type { CreativeActivityItem, FreeTimeSlot } from '../../../types/dayrhythm';
import { computeCreativePlacements } from '../../rhythm/creativePlacements';
import { seeded } from '../simulation/fixtures.test-helpers';

const ISO = '2026-03-03';
const activity = (id: string, sessionMinutes: number, patch: Partial<CreativeActivityItem> = {}): CreativeActivityItem => ({
  id, name: id, emoji: '🎨', cadence: 'weekly', goalCount: 3, weeklyGoalSessions: 3, sessionMinutes, loggedDates: [],
  scheduledTime24: '', calendarEventId: '', expiresOnDate: '', ...patch,
} as CreativeActivityItem);
const free = (...spans: Array<[number, number]>): FreeTimeSlot[] =>
  spans.map(([startMin, endMin]) => ({ startMin, endMin, durationMin: endMin - startMin }));

/** Every slot each activity was given while the clock ran from `from` to midnight. */
function runDay(list: CreativeActivityItem[], slots: FreeTimeSlot[], from = 0) {
  const seen = new Map<string, Set<number>>();
  for (let now = from; now < 1440; now++) {
    const placed = computeCreativePlacements(list, slots, ISO, now).filter((p) => p.suggestedSlot);
    for (const { activity: a, suggestedSlot: s } of placed) {
      expect(s!.endMin, `${a.id} at ${now}`).toBeGreaterThan(now);
      expect(s!.startMin % 5, `${a.id} at ${now}`).toBe(0);
      expect(slots.some((f) => f.startMin <= s!.startMin && s!.endMin <= f.endMin), `${a.id} at ${now}`).toBe(true);
      seen.set(a.id, (seen.get(a.id) ?? new Set()).add(s!.startMin));
    }
    placed.forEach((p, i) => placed.slice(i + 1).forEach((q) =>
      expect(p.suggestedSlot!.startMin < q.suggestedSlot!.endMin && q.suggestedSlot!.startMin < p.suggestedSlot!.endMin, `overlap at ${now}`).toBe(false)));
  }
  return seen;
}

describe('creative activity slots through a day', () => {
  it('offers one start per session length instead of a new one every 5 minutes', () => {
    const seen = runDay([activity('draw', 45)], free([543, 715], [1100, 1200]));
    expect([...seen.get('draw')!]).toEqual([545, 600, 655, 1100, 1155]);
  });

  it('gives no slot once nothing is left today', () => {
    expect(computeCreativePlacements([activity('draw', 45)], free([543, 715]), ISO, 720)[0].suggestedSlot).toBeNull();
  });

  it('one passed activity never moves another that is still ahead', () => {
    const list = [activity('a', 45), activity('b', 30)];
    const slots = free([540, 900]);
    const at = (now: number) => computeCreativePlacements(list, slots, ISO, now).map((p) => p.suggestedSlot?.startMin);
    expect(at(0)).toEqual([540, 595]);
    expect(at(586)).toEqual([635, 595]);
    expect(at(626)).toEqual([635, 690]);
  });

  it('finishing one leaves the others where they are', () => {
    const slots = free([540, 900]);
    const at = (done: string[]) => computeCreativePlacements(
      [activity('a', 45, done.includes('a') ? { loggedDates: [ISO] } : {}), activity('b', 60)], slots, ISO, 590,
    ).map((p) => p.suggestedSlot?.startMin);
    expect(at([])).toEqual([665, 595]);
    expect(at(['a'])).toEqual([undefined, 595]);
  });

  it('holds for 60 random days with several activities', () => {
    const rnd = seeded(41);
    for (let day = 0; day < 60; day++) {
      let cursor = 300 + Math.floor(rnd() * 60);
      const spans: Array<[number, number]> = [];
      while (cursor < 1300) {
        const end = Math.min(1380, cursor + 20 + Math.floor(rnd() * 200));
        spans.push([cursor, end]);
        cursor = end + 20 + Math.floor(rnd() * 60);
      }
      const list = Array.from({ length: 1 + Math.floor(rnd() * 4) }, (_, i) => activity(`x${i}`, 15 + Math.floor(rnd() * 15) * 5));
      const seen = runDay(list, free(...spans));
      for (const a of list) expect(seen.get(a.id)?.size ?? 0, `day ${day} ${a.id}`).toBeLessThanOrEqual(Math.ceil(1440 / (a.sessionMinutes + 10)));
    }
  }, 20_000);
});
