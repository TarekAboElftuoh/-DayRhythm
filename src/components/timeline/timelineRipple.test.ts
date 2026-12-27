import { describe, expect, it } from 'vitest';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { rippleShiftFollowingBlocks } from './timelineRipple';

function makeItem(id: string, startMin: number, durationMin: number, extra?: Partial<DayTimelinePlacedItem>): DayTimelinePlacedItem {
  return {
    id,
    kind: 'task',
    sourceId: id,
    title: id,
    emoji: '📌',
    startMin,
    endMin: startMin + durationMin,
    durationMin,
    completed: false,
    energyCategory: 'light',
    ...extra,
  };
}

function makeLocked(id: string, startMin: number, endMin: number, kind: DayTimelineLockedBlock['kind'] = 'prayer'): DayTimelineLockedBlock {
  return {
    id,
    kind,
    titleAr: id,
    emoji: '🕌',
    startMin,
    endMin,
    durationMin: endMin - startMin,
    isLocked: true,
  };
}

describe('rippleShiftFollowingBlocks', () => {
  it('shifts subsequent user blocks by +15m aligned to 5m and leaves earlier/anchor/system items untouched', () => {
    const anchor = makeItem('anchor', 9 * 60, 30);
    const earlier = makeItem('earlier', 8 * 60, 30);
    const waterSys = makeItem('water_1', 9 * 60 + 30, 5, { sourceId: 'water_1', emoji: '💧' });
    const next1 = makeItem('next1', 9 * 60 + 32, 28); // unaligned 09:32 -> +15 = 09:47 -> snaps to 09:45
    const next2 = makeItem('next2', 10 * 60 + 15, 30);

    const changes = rippleShiftFollowingBlocks({
      anchorItem: anchor,
      placedBlocks: [earlier, anchor, waterSys, next1, next2],
      lockedBlocks: [],
    });

    expect(changes.map((c) => ({ id: c.item.id, nextStartMin: c.nextStartMin }))).toEqual([
      { id: 'next1', nextStartMin: 9 * 60 + 45 },
      { id: 'next2', nextStartMin: 10 * 60 + 30 },
    ]);
    for (const c of changes) expect(c.nextStartMin % 5).toBe(0);
  });

  it('jumps cleanly over locked prayer anchors and cascades following blocks without overlap', () => {
    const anchor = makeItem('anchor', 11 * 60, 30);
    const beforeDhuhr = makeItem('before', 11 * 60 + 35, 25); // 11:35-12:00 -> +15 hits prayer 12:03-12:18 -> jumps to 12:20
    const afterDhuhr = makeItem('after', 12 * 60 + 20, 30); // 12:20-12:50 -> pushed after before's new end (12:45) -> 12:45
    const dhuhr = makeLocked('dhuhr', 12 * 60 + 3, 12 * 60 + 18, 'prayer');
    const systemHint = makeLocked('sys', 13 * 60, 13 * 60 + 10, 'system');

    const changes = rippleShiftFollowingBlocks({
      anchorItem: anchor,
      placedBlocks: [anchor, beforeDhuhr, afterDhuhr],
      lockedBlocks: [dhuhr, systemHint],
    });

    expect(changes).toHaveLength(2);
    expect(changes[0].item.id).toBe('before');
    expect(changes[0].nextStartMin).toBe(12 * 60 + 20);
    expect(changes[0].nextStartMin % 5).toBe(0);
    expect(changes[1].item.id).toBe('after');
    expect(changes[1].nextStartMin).toBe(12 * 60 + 45);
    expect(changes[1].nextStartMin % 5).toBe(0);
  });

  it('does not push blocks into locked sleep anchors near end of day', () => {
    const anchor = makeItem('anchor', 22 * 60, 30);
    const lateBlock = makeItem('late', 22 * 60 + 30, 30); // 22:30-23:00; sleep starts 23:00
    const sleep = makeLocked('sleep', 23 * 60, 24 * 60 + 6 * 60, 'sleep');

    const changes = rippleShiftFollowingBlocks({
      anchorItem: anchor,
      placedBlocks: [anchor, lateBlock],
      lockedBlocks: [sleep],
    });

    expect(changes).toEqual([]);
  });

  it('jumps over back-to-back locked anchors (e.g. prayer + nap)', () => {
    const anchor = makeItem('anchor', 12 * 60, 20);
    const task = makeItem('task', 12 * 60 + 30, 30);
    const dhuhr = makeLocked('dhuhr', 12 * 60 + 35, 12 * 60 + 50, 'prayer');
    const nap = makeLocked('nap', 12 * 60 + 50, 13 * 60 + 22, 'nap');

    const changes = rippleShiftFollowingBlocks({
      anchorItem: anchor,
      placedBlocks: [anchor, task],
      lockedBlocks: [dhuhr, nap],
    });

    expect(changes).toHaveLength(1);
    expect(changes[0].nextStartMin).toBe(13 * 60 + 25);
    expect(changes[0].nextStartMin % 5).toBe(0);
  });

  it('skips live magnet-linked habits so ripple shift never silently detaches them', () => {
    const anchor = makeItem('anchor', 10 * 60, 20);
    const magnetHabit = makeItem('mag', 10 * 60 + 30, 15, {
      kind: 'habit',
      habit: {
        id: 'mag', title: 'أذكار', status: 'active', anchor: 'after-dhuhr', durationMin: 15, completedDates: [],
        magnet: { period: 'dhuhr', edge: 'after' },
      },
    });
    const normalTask = makeItem('task', 10 * 60 + 50, 20);

    const changes = rippleShiftFollowingBlocks({
      anchorItem: anchor,
      placedBlocks: [anchor, magnetHabit, normalTask],
      lockedBlocks: [],
    });

    expect(changes.map((c) => c.item.id)).toEqual(['task']);
  });
});
