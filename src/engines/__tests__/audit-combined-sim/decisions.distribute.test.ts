/** Owner decisions on «توزيع الكل»: who picks a slot first, and that Google meetings are left out. */
import { describe, expect, it, vi } from 'vitest';
import type React from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { migrateDayTask } from '../../../components/dashboard/dayTaskModel';
import { useUnplacedTrayLayer } from '../../../components/timeline/useUnplacedTrayLayer';
import type { DayTimelineModel } from '../../rhythm/timelineTypes';
import { calendarEventsToBlocks } from '../../rhythm/calendarEventBlocks';
import { selectTimedDayTasksOn, selectUntimedDayTasksOn } from '../../rhythm/dayTaskTimeline';
import { buildDayTimelineModel } from '../../rhythm/timelineBuilder';
import { dayOf, TZ } from '../simulation/fixtures.test-helpers';
import { eventOn } from './world.test-helpers';

const ISO = '2026-03-25';
const d = dayOf(ISO);
const adhan = d.prayers.find((p) => p.id === 'dhuhr')!.adhanMinutes;
type Input = Parameters<typeof buildDayTimelineModel>[0];
const build = (over: Partial<Input>) => buildDayTimelineModel({
  prayers: d.prayers, plan: d.plan, profile: d.profile, todayIso: ISO, weekday: d.weekday, timeZone: TZ, nowMin: 540, ...over,
});
const row = (id: string, patch: object = {}) => migrateDayTask({ id, title: id, scheduledDate: ISO, durationMin: 30, createdAt: 1, updatedAtMs: 1, ...patch }, id);
const trayOf = (rows: ReturnType<typeof row>[], over: Partial<Input> = {}) => build({
  dayTasks: selectTimedDayTasksOn(rows, ISO), untimedDayTasks: selectUntimedDayTasksOn(rows, ISO), ...over,
});
const bySlot = (model: DayTimelineModel) => [...model.unplacedBlocks]
  .sort((a, b) => (a.suggestedSlot?.startMin ?? 9999) - (b.suggestedSlot?.startMin ?? 9999)).map((u) => u.sourceId);

describe('who gets the earliest slot', () => {
  it('high priority first, then the nearest deadline, then list order', () => {
    const rows = [
      row('plain'), row('low', { priority: 'low', dueDate: ISO }), row('later', { dueDate: '2026-04-02' }),
      row('evening', { dueDate: ISO }), row('noon', { dueDate: ISO, dueTime: '12:00' }), row('plain2'), row('high', { priority: 'high' }),
    ];
    const model = trayOf(rows);
    expect(bySlot(model)).toEqual(['high', 'noon', 'evening', 'later', 'plain', 'plain2', 'low']);
    expect(model.unplacedBlocks.map((u) => u.sourceId)).toEqual(rows.map((r) => r.id)); // the tray keeps its own order
  });

  it('a timed task pushed out by a prayer keeps its priority', () => {
    const at = `${String(Math.floor(adhan / 60)).padStart(2, '0')}:${String(adhan % 60).padStart(2, '0')}`;
    const both = [row('first', { scheduledTime: at }), row('urgent', { scheduledTime: at, priority: 'high' })];
    const near = (id: string) => Math.abs(trayOf(both).unplacedBlocks.find((u) => u.sourceId === id)!.suggestedSlot!.startMin - adhan);
    expect(near('urgent')).toBeLessThan(near('first'));
  });
});

describe('Google meetings', () => {
  const meeting = eventOn(ISO, TZ, 'meet', adhan, 30);
  const local = { ...calendarEventsToBlocks([eventOn(ISO, TZ, 'mine', adhan, 30)], ISO, TZ)[0], id: 'mine', googleEventId: undefined, source: 'offline' as const };
  const at = `${String(Math.floor(adhan / 60)).padStart(2, '0')}:${String(adhan % 60).padStart(2, '0')}`;
  const model = trayOf([row('t', { scheduledTime: at, priority: 'low' })], { blocks: [...calendarEventsToBlocks([meeting], ISO, TZ), local], calendarEvents: [meeting] });

  it('are not in the batch, keep a manual suggestion, and never take a better slot from a task', () => {
    const onConfirmAutoPlace = vi.fn();
    let layer: ReturnType<typeof useUnplacedTrayLayer> | undefined;
    const Probe: React.FC = () => {
      layer = useUnplacedTrayLayer({
        model, language: 'ar', dateIso: ISO, nowMinutes: 540, isSyncingAutoPlace: false, gridMode: false,
        commit: () => {}, onConfirmAutoPlace, onEditItem: () => {}, onCancelItem: () => {},
      });
      return null;
    };
    renderToStaticMarkup(createElement(Probe));
    expect(layer!.placeableItems.map((u) => u.sourceId).sort()).toEqual(['mine', 't']);
    expect(layer!.trayProps).toMatchObject({ placeableCount: 2, noTimeCount: 0 });
    const meet = model.unplacedBlocks.find((u) => u.googleEventId === 'meet')!;
    expect(meet.suggestedSlot).not.toBeNull();
    layer!.trayProps.onAutoPlaceItem(meet);
    expect(onConfirmAutoPlace).toHaveBeenCalledWith([meet]);
    const gap = (id: string) => Math.abs(model.unplacedBlocks.find((u) => u.sourceId === id)!.suggestedSlot!.startMin - adhan);
    expect(gap('t')).toBeLessThanOrEqual(gap(meet.sourceId));
  });
});
