/** Owner decisions on events: one clash mark, one warning before a prayer, and events of a day or more. */
import { describe, expect, it } from 'vitest';
import type { DynamicHabit } from '../../../types/dayrhythm';
import { sanitizeDynamicHabit } from '../../../firebase/habitSanitizers';
import { calendarEventsToBlocks } from '../../rhythm/calendarEventBlocks';
import { applyEventOverlap } from '../../rhythm/eventOverlapPrefs';
import { buildDayTimelineModel } from '../../rhythm/timelineBuilder';
import { evaluateEventSlotConflict } from '../../rhythm/occupiedSchedule';
import { finalizeChatStreamResult } from '../../../services/gemini/chatStreamFinalize';
import type { ChatRequestPayload } from '../../../services/gemini/config';
import { dayOf, TZ } from '../simulation/fixtures.test-helpers';
import { eventOn, hhmm } from './world.test-helpers';

const ISO = '2026-03-25'; // an ordinary Wednesday
const d = dayOf(ISO);
type Input = Parameters<typeof buildDayTimelineModel>[0];
const build = (over: Partial<Input>) => buildDayTimelineModel({
  prayers: d.prayers, plan: d.plan, profile: d.profile, todayIso: ISO, weekday: d.weekday, timeZone: TZ, nowMin: 540, ...over,
});
const withEvents = (events: ReturnType<typeof eventOn>[], over: Partial<Input> = {}) =>
  build({ blocks: calendarEventsToBlocks(events, ISO, TZ), calendarEvents: events, ...over });

describe('a task or a fixed habit on top of an event', () => {
  const meeting = eventOn(ISO, TZ, 'meet', 600, 60);
  const habit = (patch: Partial<DynamicHabit> = {}) =>
    sanitizeDynamicHabit({ id: 'h', title: 'h', status: 'active', anchor: 'duha', durationMin: 20, completedDates: [], fixedTime24: hhmm(620), ...patch });
  const task = (patch = {}) => ({ id: 't', title: 't', startMin: 620, durationMin: 20, completed: false, ...patch });
  const marked = (over: Partial<Input>) => withEvents([meeting], over).placedBlocks.filter((p) => p.taskClash).map((p) => p.sourceId);

  it('shows the clash mark', () => {
    expect(marked({ dayTasks: [task()] })).toEqual(['t']);
    expect(marked({ habits: [habit()] })).toEqual(['h']);
    expect(marked({ habits: [habit({ fixedTime24: undefined, dailyOverrides: { [ISO]: { startMin: 590, durationMin: 20, unplaced: false, updatedAtMs: 1 } } })] })).toEqual(['h']);
  });

  it('shows none when they only touch, are done, take no time or may overlap', () => {
    expect(marked({ dayTasks: [task({ startMin: 660 })], habits: [habit({ fixedTime24: hhmm(580) })] })).toEqual([]);
    expect(marked({ dayTasks: [task({ allowOverlap: true })] })).toEqual([]);
    expect(marked({ dayTasks: [task({ completed: true })], habits: [habit({ completedDates: [ISO] })] })).toEqual([]);
    expect(marked({ habits: [habit({ reminderOnly: true })] })).toEqual([]);
    applyEventOverlap({ meet: true });
    expect(marked({ dayTasks: [task()] })).toEqual([]);
    applyEventOverlap({});
  });

  it('ignores water, sun and creative cards', () => {
    const block = (id: string, source: string) => ({ ...calendarEventsToBlocks([meeting], ISO, TZ)[0], id, source, googleEventId: undefined });
    const blocks = [block('sunlight_noon', 'offline'), block('creative_x', 'creative')] as Input['blocks'];
    expect(build({ blocks, dayTasks: [task()], habits: [] }).placedBlocks.filter((p) => p.taskClash)).toEqual([]);
  });
});

describe('an event just before a prayer', () => {
  const adhan = d.prayers.find((p) => p.id === 'asr')!.adhanMinutes;
  const WARNING = 'يتعارض مع فترة الحماية قبل صلاة العصر';
  const at = (startMin: number, durationMin: number) => withEvents([eventOn(ISO, TZ, 'e', startMin, durationMin)]);
  const form = (startMin: number, durationMinutes: number) => evaluateEventSlotConflict({
    targetDateIso: ISO, todayIso: ISO, today: { prayers: d.prayers, plan: d.plan, placedBlocks: [], lockedBlocks: [] },
    profile: d.profile, time24: hhmm(startMin), durationMinutes, allowOverlap: false,
  }).conflict.warnings;
  const chat = (startMin: number, durationMinutes: number) => {
    let reply = { text: '', kept: false };
    finalizeChatStreamResult({
      fullText: 'جهزت الموعد للتأكيد', startedAt: 0, memoriesAppliedCount: 0, activeModelUsed: 'x', usedReadTools: false,
      collectedFnCalls: [{ name: 'propose_calendar_actions', args: { actions: [{ operation: 'create', title: 'لقاء', dateIso: ISO, startTime24: hhmm(startMin), durationMinutes }] } }],
      payload: {
        message: 'x', settingsSnapshot: { lifeProfile: d.profile },
        localReadState: { calendarEvents: [], day: { dateIso: ISO, timeZone: TZ, plan: d.plan, prayers: d.prayers } },
      } as unknown as ChatRequestPayload,
      handlers: { onDone: (r: { text: string; pendingProposal?: unknown }) => { reply = { text: r.text, kept: Boolean(r.pendingProposal) }; } } as never,
    });
    return reply;
  };

  it('stays in place with the same warning on the grid, in the form and in the chat', () => {
    const [p] = at(adhan - 30, 30).placedBlocks;
    expect(p).toMatchObject({ startMin: adhan - 30, endMin: adhan, taskClash: true, subtitleAr: expect.stringContaining(WARNING) });
    expect(form(adhan - 30, 30)).toEqual([p.subtitleAr]);
    const { text, kept } = chat(adhan - 30, 30);
    expect(kept).toBe(true);
    expect(text).toContain(p.subtitleAr);
  });

  it('goes to the tray only when it runs into the prayer itself', () => {
    const { placedBlocks, unplacedBlocks: [u] } = at(adhan - 30, 31);
    expect([placedBlocks.length, u.conflictKind]).toEqual([0, 'prayer']);
    expect(u.conflictReasonAr).toContain('يتعارض مع صلاة العصر');
    expect(form(adhan - 30, 31)[0]).not.toContain(WARNING);
    expect(chat(adhan - 30, 31).kept).toBe(false);
  });

  it('says nothing for an event that ends before the guard', () => {
    expect(at(adhan - 60, 30).placedBlocks[0]).not.toHaveProperty('taskClash');
    expect(form(adhan - 60, 30)).toEqual([]);
    expect(chat(adhan - 60, 30).text).not.toContain(WARNING);
  });

  it('a task in the same minutes still waits in the tray', () => {
    const model = build({ dayTasks: [{ id: 't', title: 't', startMin: adhan - 3, durationMin: 3, completed: false }] });
    expect(model.unplacedBlocks.map((u) => u.sourceId)).toEqual(['t']);
  });
});
