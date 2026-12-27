import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDayTimelineModel } from './timelineBuilder';
import { applyEventOverlap, EVENT_OVERLAP_STORAGE_KEY, getEventOverlap, sanitizeEventOverlap, setEventOverlap, subscribeEventOverlap, toggleEventOverlap } from './eventOverlapPrefs';
import { applyQueuedCalendarActions } from '../../app/applyQueuedCalendarActions';
import { applyOfflineActionsToBlocks } from '../../app/applyOfflineActionsHelper';
import { ISO, plan, prayers, profile } from './magnetFixtures.test-helpers';
import type { ScheduleBlock } from '../../types/dayrhythm';

describe('event overlap preferences', () => {
  const setItem = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem });
    applyEventOverlap({});
    setItem.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('persists the on and off choices and notifies subscribers', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeEventOverlap(listener);
    expect(toggleEventOverlap('event_a')).toBe(true);
    expect(setItem).toHaveBeenLastCalledWith(EVENT_OVERLAP_STORAGE_KEY, '{"event_a":true}');
    const reloaded = sanitizeEventOverlap({ event_a: true, invalid: false });
    expect(reloaded).toEqual({ event_a: true });
    expect(getEventOverlap('event_a')).toBe(true);
    expect(toggleEventOverlap('event_a')).toBe(false);
    expect(setItem).toHaveBeenLastCalledWith(EVENT_OVERLAP_STORAGE_KEY, '{}');
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('accepts remote replacements without writing local storage', () => {
    applyEventOverlap({ a: true });
    applyEventOverlap({ b: true });
    expect(getEventOverlap('a')).toBe(false);
    expect(getEventOverlap('b')).toBe(true);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('uses the Google event id and leaves the timeline title intact', () => {
    const block: ScheduleBlock = {
      id: 'gcal_primary_e1', googleEventId: 'e1', emojiPair: '📅', categoryAr: '🧩 موعد',
      startMin: 540, durationMin: 10, minDurationMin: 5, isAnchor: false,
      travelGroup: 'B_WORK', canShiftEvening: true, completed: false, deleted: false,
    };
    applyEventOverlap({ e1: true });
    const model = buildDayTimelineModel({ prayers, plan, profile, todayIso: ISO, blocks: [block] });
    expect(model.placedBlocks.find((item) => item.scheduleBlockId === block.id))
      .toMatchObject({ allowOverlap: true, title: '🧩 موعد' });
  });

  it('applies allowOverlap immediately when creating queued or offline events', () => {
    expect(setEventOverlap('ev_idempotent', true)).toBe(true);
    expect(setEventOverlap('ev_idempotent', true)).toBe(true);
    expect(setItem).toHaveBeenCalledTimes(1);

    const queued = applyQueuedCalendarActions([], [
      { operation: 'create', title: 'اجتماع متداخل', dateIso: ISO, startTime24: '10:00', durationMinutes: 30, allowOverlap: true },
      { operation: 'create', title: 'اجتماع عادي', dateIso: ISO, startTime24: '11:00', durationMinutes: 30 },
    ], 'Africa/Cairo');
    expect(getEventOverlap(queued[0].id)).toBe(true);
    expect(getEventOverlap(queued[1].id)).toBe(false);

    const offline = applyOfflineActionsToBlocks([], [
      { operation: 'create', title: 'موعد محلي', dateIso: ISO, startTime24: '09:00', durationMinutes: 15, allowOverlap: true },
    ]);
    expect(getEventOverlap(offline[0].id)).toBe(true);
    const model = buildDayTimelineModel({ prayers, plan, profile, todayIso: ISO, blocks: offline });
    expect(model.placedBlocks.find((item) => item.scheduleBlockId === offline[0].id)?.allowOverlap).toBe(true);
  });
});
