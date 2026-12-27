import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DayTimelineLockedBlock } from '../../engines/lifeRhythmEngine';
import { SLEEP_TAIL_BLOCK_ID } from '../../engines/rhythm/timelineTypes';
import { LockedTimeBlockCard } from './TimeBlockStaticCards';

const sleep = (id: string, titleAr: string, startMin: number, endMin: number): DayTimelineLockedBlock => ({
  id, kind: 'sleep', titleAr, emoji: '🛏️', startMin, endMin, durationMin: endMin - startMin, isLocked: true,
});
const html = (block: DayTimelineLockedBlock, language: 'ar' | 'en', isContinuation = false) =>
  renderToStaticMarkup(createElement(LockedTimeBlockCard, { block, topPx: 0, heightPx: 44, language, isNow: false, isContinuation }));

describe('sleep slice labels', () => {
  it('labels the morning tail as continuation in both languages, without the -p2 key', () => {
    const tail = sleep(SLEEP_TAIL_BLOCK_ID, 'تتمة النوم', 0, 297);
    expect(html(tail, 'ar')).toContain('تتمة النوم');
    expect(html(tail, 'en')).toContain('Sleep continuation');
  });

  it("keeps tonight's title and the legacy -p2 continuation path", () => {
    const night = sleep('locked_seasonal_sleep', 'النوم الليلي الموسمي', 1327, 1440);
    expect(html(night, 'ar')).toContain('النوم الليلي الموسمي');
    expect(html(night, 'ar', true)).toContain('تتمة النوم');
  });
});

// The list sort is inline in both views, so pin the guard as a source contract.
describe('list view order', () => {
  it.each(['src/components/DayTimelineView.tsx', 'src/components/dashboard/TomorrowTimeline.tsx'])(
    '%s sorts the morning tail first',
    (path) => {
      expect(readFileSync(path, 'utf8')).toContain('sortMin: b.id === SLEEP_TAIL_BLOCK_ID ? -1 :');
    },
  );
});
