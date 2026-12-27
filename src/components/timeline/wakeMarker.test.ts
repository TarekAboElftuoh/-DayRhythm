import { describe, expect, it } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../../engines/rhythm/constants';
import { buildLockedIntervalsAndBlocks } from '../../engines/rhythm/timelineIntervals';
import { buildSystemBackgroundBlocks } from '../../engines/rhythm/timelineSystemBlocks';
import { SLEEP_TAIL_BLOCK_ID } from '../../engines/rhythm/timelineTypes';
import type { DailyRhythmPlan, PrayerTimeItem } from '../../types/dayrhythm';
import { createDayYMapper } from './dayYMapper';
import { buildGridStructure, buildSpans, SUHOOR_ANCHOR_PX, WAKE_ANCHOR_PX } from './timeGridLayout';

const prayers = [{ id: 'fajr', nameAr: 'الفجر', adhanMinutes: 300, emojiPair: '🕌', isObligatory: true }] as unknown as PrayerTimeItem[];

const grid = (over: Record<string, unknown>) => {
  const plan = {
    bedtimeMin: 1290, wakeMin: 285, dayStartMin: 285, coreNightSleepMin: 435, isFastingToday: false,
    suhoorStartMin: null, qailulahStartMin: null, qailulahDurationMin: 0, ...over,
  } as unknown as DailyRhythmPlan;
  const { lockedBlocks } = buildLockedIntervalsAndBlocks(prayers, plan, DEFAULT_LIFE_PROFILE, 4);
  lockedBlocks.push(...buildSystemBackgroundBlocks(prayers, plan, [], [], 4, lockedBlocks));
  lockedBlocks.sort((a, b) => a.startMin - b.startMin);
  const hard = lockedBlocks.filter((b) => b.id !== 'sunrise_daily');
  const y = createDayYMapper(hard, 2, undefined, buildSpans(buildGridStructure(hard, [], {}), null, 0, 1, 800));
  const height = (a: number, b: number) => y.minToY(b) - y.minToY(a);
  return { find: (id: string) => hard.find((b) => b.id === id), height };
};

describe('wake / suhoor ribbons', () => {
  it('draws wake as a slim marker below sleep', () => {
    const { find, height } = grid({});
    expect(find('wakeup_daily')?.startMin).toBe(285);
    expect(height(285, 290)).toBeCloseTo(WAKE_ANCHOR_PX, 4);
  });

  it('on a fasting day with a normal tomorrow, folds wake into Suhoor and keeps it out of the sleep slice', () => {
    // Night ends at Fajr - 15, but today's fasting wake is Fajr - 45.
    const { find, height } = grid({ isFastingToday: true, dayStartMin: 255 });
    expect(find('wakeup_daily')).toBeUndefined();
    expect(find('locked_suhoor')?.titleAr).toBe('الاستيقاظ والسحور');
    expect(find(SLEEP_TAIL_BLOCK_ID)).toMatchObject({ startMin: 0, endMin: 255, titleAr: 'تتمة النوم' });
    expect(find('locked_seasonal_sleep')).toMatchObject({ startMin: 1290, endMin: 1440 });
    expect(height(0, 255)).toBeCloseTo(44, 4);
    expect(height(255, find('locked_prayer_fajr')!.startMin)).toBeCloseTo(SUHOOR_ANCHOR_PX, 4);
  });
});
