/** Where events, creative cards, short gaps and mosque events meet the free-time search and the shift buttons. */
import { describe, expect, it } from 'vitest';
import type { ScheduleBlock } from '../../../types/dayrhythm';
import { planCascadeReplan } from '../../rhythm/cascadeReplan';
import { calendarEventsToBlocks } from '../../rhythm/calendarEventBlocks';
import { checkSmartScheduleConflict } from '../../rhythm/smartConflicts';
import { buildDayTimelineModel } from '../../rhythm/timelineBuilder';
import type { DayTimelinePlacedItem } from '../../rhythm/timelineTypes';
import { rippleShiftFollowingBlocks } from '../../../components/timeline/timelineRipple';
import { initialDraft } from '../../../components/timeline/useBlockEditorDraft';
import { sanitizeDynamicHabit } from '../../../firebase/habitSanitizers';
import { dayOf, TZ } from '../simulation/fixtures.test-helpers';
import { eventOn } from './world.test-helpers';

const ISO = '2026-03-10'; // after Dhuhr fasting still applies; free from 13:00 to Asr
const d = dayOf(ISO);
type Input = Partial<Parameters<typeof buildDayTimelineModel>[0]>;
const build = (over: Input) => buildDayTimelineModel({
  prayers: d.prayers, plan: d.plan, profile: d.profile, todayIso: ISO, weekday: d.weekday, timeZone: TZ, nowMin: 540, ...over,
});
const untimed = (durationMin: number, requestedStartMin: number | null = null) => [{ id: 'u', title: 'x', durationMin, requestedStartMin }];
const block = (id: string, startMin: number, durationMin: number, patch: Partial<ScheduleBlock> = {}): ScheduleBlock =>
  ({ id, categoryAr: id, emojiPair: '📅', startMin, durationMin, source: 'google_calendar', ...patch } as ScheduleBlock);
const placed = (id: string, startMin: number, durationMin: number, patch: Partial<DayTimelinePlacedItem> = {}): DayTimelinePlacedItem =>
  ({ id, kind: 'task', sourceId: id, title: id, emoji: '📌', startMin, endMin: startMin + durationMin, durationMin, completed: false, energyCategory: 'light', ...patch });

describe('free time follows what is really on the grid', () => {
  it('an event moved elsewhere today frees its old time', () => {
    const ev = eventOn(ISO, TZ, 'm', 540, 150);
    const moved = calendarEventsToBlocks([ev], ISO, TZ).map((b) => ({ ...b, startMin: 840, durationMin: 30 }));
    const slot = build({ blocks: moved, calendarEvents: [ev], untimedDayTasks: untimed(60) }).unplacedBlocks[0].suggestedSlot;
    expect(slot?.startMin).toBe(540);
  });

  it('an event waiting in the tray does not block its own nearest slot', () => {
    const dhuhr = d.prayers.find((p) => p.id === 'dhuhr')!.adhanMinutes;
    const ev = eventOn(ISO, TZ, 'm', dhuhr - 30, 90);
    const [u] = build({ blocks: calendarEventsToBlocks([ev], ISO, TZ), calendarEvents: [ev] }).unplacedBlocks;
    expect(u.conflictKind).toBe('prayer');
    expect(Math.abs(u.suggestedSlot!.startMin - (dhuhr - 30))).toBeLessThanOrEqual(69);
  });

  it('an event that is not drawn at its real length still holds its time', () => {
    const isha = d.prayers.find((p) => p.id === 'isha')!.adhanMinutes;
    const long = eventOn(ISO, TZ, 'trip', 600, 26 * 60);
    const taraweeh = { ...eventOn(ISO, TZ, 'tar', isha + 5, 90), summary: '🕌 تراويح' };
    for (const [ev, from, to] of [[long, 600, 1440], [taraweeh, isha + 5, isha + 95]] as const) {
      const model = build({ blocks: calendarEventsToBlocks([ev], ISO, TZ), calendarEvents: [ev], untimedDayTasks: untimed(20, from + 30) });
      const slot = model.unplacedBlocks.find((u) => u.dayTaskId === 'u')?.suggestedSlot;
      if (slot) expect(slot.endMin <= from || slot.startMin >= to, `${ev.id} ${slot.startMin}`).toBe(true);
    }
  });

  it('never suggests a time under a creative card', () => {
    const model = build({ blocks: [block('creative_c', 600, 60, { source: 'creative' })], untimedDayTasks: untimed(60, 600) });
    const s = model.unplacedBlocks[0].suggestedSlot!;
    expect(s.startMin >= 660 || s.endMin <= 600).toBe(true);
  });

  it('a zero-length event keeps the same room on the grid and in free time', () => {
    const model = build({ blocks: [block('z', 600, 0)], untimedDayTasks: untimed(30, 600) });
    const [z] = model.placedBlocks;
    const s = model.unplacedBlocks[0].suggestedSlot!;
    expect(s.startMin >= z.endMin || s.endMin <= z.startMin).toBe(true);
  });

  it('offers a short task the short gap it fits in', () => {
    const wall = (id: string, from: number, to: number) => block(id, from, to - from);
    const blocks = [wall('a', 540, 700), wall('b', 710, 715), wall('c', 780, 900), wall('e', 960, 1060), wall('f', 1110, 1160), wall('g', 1190, 1250)];
    const model = build({ blocks, untimedDayTasks: untimed(5) });
    expect(model.unplacedBlocks.find((u) => u.dayTaskId === 'u')?.suggestedSlot?.startMin).toBe(700);
  });

  it('shows a mosque lesson far from any prayer, still hides a calendar copy of the prayer', () => {
    const asr = d.prayers.find((p) => p.id === 'asr')!.adhanMinutes;
    const lesson = block('lesson', 600, 45, { isAnchor: true, emojiPair: '🕌' });
    const copy = block('copy', asr, 15, { isAnchor: true, emojiPair: '🕌' });
    const model = build({ blocks: [lesson, copy] });
    expect([...model.placedBlocks, ...model.unplacedBlocks].map((p) => p.sourceId)).toEqual(['lesson']);
  });
});

describe('conflict suggestions and long events', () => {
  const check = (time24: string, durationMinutes: number, occupiedBlocks: ScheduleBlock[]) => checkSmartScheduleConflict({
    time24, durationMinutes, dateIso: ISO, prayers: d.prayers, plan: d.plan, profile: d.profile, occupiedBlocks,
  });

  it('a 0-minute event is never sent back into the clash, and suggestions sit on the 5-minute grid', () => {
    const busy = [block('b', 600, 60)];
    const first = check('10:10', 0, busy);
    expect(first.suggestedTime24).toBe('09:55');
    expect(check(first.suggestedTime24!, 0, busy).hasConflict).toBe(false);
    for (let m = 420; m < 1200; m += 5) {
      const s = check(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, 25, busy).suggestedTime24;
      if (s) expect(Number(s.slice(3)) % 5, s).toBe(0);
    }
  });

  it('sees a clash after the eighth hour, and opens a 10-hour event at its real length', () => {
    expect(check('08:00', 600, [block('b', 1065, 10)]).warnings.join()).toContain('b');
    expect(initialDraft({ startMin: 480, durationMin: 600 }).durationMin).toBe(600);
  });
});

describe('shifting what follows', () => {
  const lockedSleep = [{ id: 's', kind: 'sleep' as const, titleAr: 's', emoji: '', startMin: 1380, endMin: 1440, durationMin: 60, isLocked: true as const }];
  const linked = sanitizeDynamicHabit({ id: 'h', title: 'h', status: 'active', anchor: 'after-dhuhr', durationMin: 20, completedDates: [], magnet: { period: 'dhuhr', edge: 'after' } });
  const ripple = (items: DayTimelinePlacedItem[], shiftMin = 15) =>
    rippleShiftFollowingBlocks({ anchorItem: items[0], placedBlocks: items, lockedBlocks: lockedSleep, shiftMin })
      .map((c) => [c.item.id, c.nextStartMin]);

  it('does not push an item onto one that has no room to move', () => {
    expect(ripple([placed('open', 1260, 30), placed('a', 1320, 30), placed('b', 1350, 30)])).toEqual([]);
  });

  it('hops over a linked habit that stays put, and keeps odd lengths apart', () => {
    expect(ripple([placed('open', 560, 30), placed('a', 615, 20), placed('m', 640, 20, { kind: 'habit', habit: linked })])).toEqual([['a', 660]]);
    expect(ripple([placed('open', 560, 30), placed('a', 600, 32), placed('b', 632, 20)])).toEqual([['a', 615], ['b', 650]]);
  });

  it('a Google meeting stays where it is, and the rest goes around it', () => {
    const meeting = eventOn(ISO, TZ, 'meet', 810, 30);
    const model = build({
      blocks: calendarEventsToBlocks([meeting], ISO, TZ), calendarEvents: [meeting],
      dayTasks: [{ id: 'a', title: 'a', startMin: 795, durationMin: 10, completed: false }, { id: 'b', title: 'b', startMin: 845, durationMin: 15, completed: false }],
    });
    const shifted = planCascadeReplan({ placedBlocks: model.placedBlocks, lockedBlocks: model.lockedBlocks, nowMin: 780, shiftMin: 15 });
    expect(shifted.moves.map((m) => [m.item.id, m.nextStartMin])).toEqual([['placed_daytask_a', 840], ['placed_daytask_b', 850]]);
    const deferred = rippleShiftFollowingBlocks({ anchorItem: placed('open', 780, 5), placedBlocks: model.placedBlocks, lockedBlocks: model.lockedBlocks, shiftMin: 15 });
    // "Defer" moves each card by the full amount; the day shift uses up gaps first.
    expect(deferred.map((c) => [c.item.id, c.nextStartMin])).toEqual([['placed_daytask_a', 840], ['placed_daytask_b', 860]]);
  });

  it('a reminder takes no time from the cascade', () => {
    const reminder = placed('r', 610, 0, { kind: 'habit', habit: { ...linked, magnet: undefined, reminderOnly: true } });
    const plan = planCascadeReplan({ placedBlocks: [reminder, placed('t', 610, 30)], lockedBlocks: [], nowMin: 600, shiftMin: 5 });
    expect(plan.moves.map((m) => [m.item.id, m.nextStartMin])).toEqual([['t', 615]]);
    const ahead = planCascadeReplan({ placedBlocks: [{ ...reminder, startMin: 620, endMin: 620 }, placed('t', 610, 30)], lockedBlocks: [], nowMin: 600, shiftMin: 10 });
    expect(ahead.moves.map((m) => [m.item.id, m.nextStartMin])).toEqual([['t', 620]]);
  });
});
