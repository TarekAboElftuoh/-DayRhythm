import { describe, expect, it } from 'vitest';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { overlapPartnerIds, wallsFor } from '../../engines/rhythm/gridWalls';
import { computeDragDisplacement } from './dragDisplacement';
import { edgesOf, magnetToEdges } from './dragMagnet';
import { markAbutting, touchingSliceKeys } from './timelineAbut';
import { assignColumns } from './timelineColumns';
import { revalidateDragDrop, stepDragFrame } from './timelineDragMath';
import { createDragSession } from './timelineDragTypes';

const task = (id: string, startMin: number, durationMin: number, allowOverlap?: boolean): DayTimelinePlacedItem => ({
  id, sourceId: id, dayTaskId: id, kind: 'task', title: id, emoji: '', startMin,
  endMin: startMin + durationMin, durationMin, completed: false, energyCategory: 'light',
  allowOverlap,
});

function habit(id: string, lockMerge = false, reminderOnly = false): DayTimelinePlacedItem {
  return {
    ...task(id, 600, 5), dayTaskId: undefined, kind: 'habit',
    habit: { id, title: id, status: 'active', anchor: 'any-free-slot', durationMin: 5, completedDates: [], lockMerge, reminderOnly },
  };
}

describe('drag edge magnet', () => {
  it('lands the dragged end on an off-grid start and keeps it on drop', () => {
    const dragged = task('drag', 720, 15);
    const neighbour = task('next', 767, 30);
    const edges = edgesOf([dragged, neighbour], dragged.id);
    const session = createDragSession(1, null, 0, dragged, 'move', true, [], edges);
    const { preview } = stepDragFrame(session, 60, 2);
    expect(preview.startMin).toBe(752);
    expect(preview.startMin + preview.durationMin).toBe(neighbour.startMin);
    expect(revalidateDragDrop(session, [])?.startMin).toBe(752);
    expect(magnetToEdges(769, 15, [767], 3)).toBe(767);
    expect(magnetToEdges(770, 15, [767], 2)).toBeNull();
  });

  it('honours the hard interval when the nearest magnet would enter it', () => {
    const dragged = task('drag', 700, 15, true);
    const next = task('next', 767, 30);
    const walls = wallsFor(dragged, {
      placedBlocks: [dragged, next, habit('other')],
      hardIntervals: [{ kind: 'prayer', startMin: 765, endMin: 785, reasonAr: '' }],
    }, []);
    expect(walls).toEqual([{ start: 765, end: 785 }]);
    const edges = edgesOf([dragged, next], dragged.id);
    const session = createDragSession(1, null, 0, dragged, 'move', true, walls, edges);
    expect(magnetToEdges(750, 15, edges, 8)).toBe(752);
    expect(stepDragFrame(session, 100, 2).preview.startMin).toBe(750);
    const boundary = stepDragFrame(session, 6, 2).preview;
    expect(boundary.startMin + boundary.durationMin).toBe(765);
    expect(boundary.blockedInterval).toEqual(walls[0]);
  });

  it('uses a five-minute point edge and excludes reminders and background items', () => {
    const background: DayTimelinePlacedItem = { ...task('water_1', 608, 5), dayTaskId: undefined, kind: 'event' };
    expect(edgesOf([task('drag', 580, 5), task('point', 607, 0), habit('reminder', false, true), background], 'drag'))
      .toEqual([607, 612]);
  });
});

describe('active slice abutment', () => {
  it('marks exact same-lane edges while short slices share one lane', () => {
    const slices = [
      { key: 'a', startMin: 600, endMin: 605, topPx: 0, heightPx: 5 },
      { key: 'b', startMin: 605, endMin: 607, topPx: 5, heightPx: 2 },
      { key: 'c', startMin: 608, endMin: 610, topPx: 8, heightPx: 2 },
    ];
    expect(touchingSliceKeys(slices)).toEqual(new Set(['a', 'b']));
    const slots = assignColumns(slices, 0);
    markAbutting(slices, slots);
    expect(slots.get('a')).toEqual({ col: 0, cols: 1, abutEnd: true });
    expect(slots.get('b')).toEqual({ col: 0, cols: 1, abutStart: true });
    expect(slots.get('c')).toEqual({ col: 0, cols: 1 });

    const separate = new Map([['a', { col: 0, cols: 2 }], ['b', { col: 1, cols: 2 }]]);
    markAbutting(slices, separate);
    expect(separate.get('a')).not.toHaveProperty('abutEnd');
    expect(separate.get('b')).not.toHaveProperty('abutStart');
  });
});

describe('drag displacement', () => {
  it('skips overlap-enabled tasks and displaces point tasks using five-minute spans', () => {
    const shared = task('shared', 601, 5, true);
    const point = task('point', 604, 0);
    const next = task('next', 608, 3);
    expect(computeDragDisplacement('drag', 600, 0, [shared, point, next], [])).toEqual([
      { item: point, startMin: 605 }, { item: next, startMin: 610 },
    ]);
    const exclusive = habit('drag', true);
    expect(computeDragDisplacement(exclusive.id, 600, 5, [exclusive, shared], []))
      .toEqual([]);
  });

  it('shares lanes with tasks and habits unless a habit locks merging', () => {
    const dragged = task('drag', 580, 5, true);
    const placed = [dragged, task('other', 601, 5), habit('flex'), habit('exclusive', true)];
    const partners = overlapPartnerIds(dragged, placed);
    expect(partners).toEqual(new Set(['other', 'flex']));
    expect(computeDragDisplacement(dragged.id, 600, 5, placed, [], [], partners))
      .toEqual([{ item: placed[3], startMin: 606 }]);
  });

  it('lets overlap-enabled events share only eligible partners and keeps hard walls', () => {
    const event = { ...task('drag', 580, 10, true), kind: 'event' as const };
    const shared = { ...task('shared', 601, 5, true), kind: 'event' as const };
    const exclusive = { ...task('exclusive', 602, 5), kind: 'event' as const };
    const placed = [event, shared, exclusive, task('task', 602, 5), habit('free'), habit('locked', true), habit('pin', false, true)];
    const partners = overlapPartnerIds(event, placed);
    expect(partners).toEqual(new Set(['shared', 'task', 'free']));
    const prayer = { id: 'prayer', kind: 'prayer' as const, titleAr: '', emoji: '', startMin: 610, endMin: 620, durationMin: 10, isLocked: true as const };
    expect(wallsFor(event, { placedBlocks: placed }, [prayer])).toEqual([{ start: 610, end: 620 }]);
    expect(computeDragDisplacement(event.id, 600, 5, placed, [prayer]).map((move) => move.item.id))
      .not.toContain('shared');
  });

  it('keeps displaced tasks outside their own hard intervals', () => {
    const point = task('point', 601, 0);
    const placed = [point];
    const model: Parameters<typeof wallsFor>[1] = {
      placedBlocks: placed, hardIntervals: [{ kind: 'nap', startMin: 607, endMin: 619, reasonAr: '' }],
    };
    expect(computeDragDisplacement('event', 600, 5, placed, [], [], new Set(), (item) => wallsFor(item, model, [])))
      .toEqual([{ item: point, startMin: 619 }]);
  });

  it('never silently displaces live prayer or sleep magnet habits on sibling drag', () => {
    const prayerMagnet: DayTimelinePlacedItem = {
      ...habit('fajr_mag'),
      startMin: 600,
      endMin: 620,
      durationMin: 20,
      habit: { ...habit('fajr_mag').habit!, durationMin: 20, magnet: { period: 'fajr', edge: 'after' } },
    };
    const sleepMagnet: DayTimelinePlacedItem = {
      ...habit('sleep_mag'),
      startMin: 605,
      endMin: 625,
      durationMin: 20,
      habit: { ...habit('sleep_mag').habit!, durationMin: 20, magnet: { period: 'sleep', edge: 'before' } },
    };
    const detachedToday: DayTimelinePlacedItem = {
      ...prayerMagnet,
      id: 'detached',
      sourceId: 'detached',
      isTodayOverride: true,
    };
    const movableTask = task('normal', 602, 10);
    const displaced = computeDragDisplacement(
      'drag',
      600,
      15,
      [prayerMagnet, sleepMagnet, detachedToday, movableTask],
      []
    );
    expect(displaced.map((d) => d.item.id)).toEqual(['detached', 'normal']);
    expect(displaced.map((d) => d.item.id)).not.toContain('fajr_mag');
    expect(displaced.map((d) => d.item.id)).not.toContain('sleep_mag');
  });
});
