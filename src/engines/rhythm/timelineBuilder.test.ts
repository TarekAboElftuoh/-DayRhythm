import { describe, expect, it } from 'vitest';
import type { ScheduleBlock } from '../../types/dayrhythm';
import { ISO, plan, prayers, profile } from './magnetFixtures.test-helpers';
import { buildDayTimelineModel } from './timelineBuilder';

const event: ScheduleBlock = {
  id: 'pre_prayer_event', categoryAr: 'موعد', emojiPair: '📅', startMin: 710,
  durationMin: 10, minDurationMin: 5, isAnchor: false, travelGroup: 'B_WORK',
  canShiftEvening: true, completed: false, deleted: false,
};
const namedPrayers = prayers.map((prayer) => prayer.id === 'dhuhr' ? { ...prayer, nameAr: 'الظهر' } : prayer);

function build(nowMin: number, block: ScheduleBlock = event) {
  return buildDayTimelineModel({ prayers: namedPrayers, plan, profile, todayIso: ISO, nowMin, blocks: [block] });
}

describe('timeline event collisions with the pre-prayer guard', () => {
  it('keeps the running event on the grid with a warning and its original time', () => {
    const model = build(717);

    expect(model.placedBlocks).toMatchObject([
      { sourceId: event.id, startMin: 710, endMin: 720, taskClash: true },
    ]);
    expect(model.placedBlocks[0].subtitleAr).toContain('فترة الحماية قبل صلاة الظهر (5 د)');
    expect(model.unplacedBlocks).toHaveLength(0);
  });

  it('keeps the future event on the grid too, and explains the five-minute guard', () => {
    const model = build(709);

    expect(model.placedBlocks).toMatchObject([
      { sourceId: event.id, startMin: 710, taskClash: true, subtitleAr: 'يتعارض مع فترة الحماية قبل صلاة الظهر (5 د)' },
    ]);
    expect(model.unplacedBlocks).toHaveLength(0);
  });

  it('keeps an event running into the prayer, and sends it to the tray once it is over', () => {
    const long = { ...event, startMin: 716, durationMin: 10 };
    expect(build(717, long).placedBlocks).toMatchObject([{ sourceId: event.id, taskClash: true }]);
    expect(build(726, long).unplacedBlocks).toMatchObject([{ sourceId: event.id, conflictKind: 'prayer' }]);
  });

  it('keeps an active prayer-only conflict in the tray with the prayer message', () => {
    const model = build(721, { ...event, startMin: 720 });

    expect(model.placedBlocks).toHaveLength(0);
    expect(model.unplacedBlocks).toMatchObject([{ sourceId: event.id, conflictKind: 'prayer' }]);
    expect(model.unplacedBlocks[0].conflictReasonAr).toContain('يتعارض مع صلاة الظهر');
  });
});
