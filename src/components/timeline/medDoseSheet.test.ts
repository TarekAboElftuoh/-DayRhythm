import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { DayTimelineLockedBlock } from '../../engines/lifeRhythmEngine';
import type { BackgroundGridItem } from './types';
import { MedDoseSheetContext, MedDoseToggleContext } from './MedDoseButtons';
import { nearbyMedBlocks } from './MedDoseSheet';
import { BackgroundTimeBlockCard } from './TimeBlockStaticCards';

const block = (id: string, startMin: number, med = true) => ({
  id, startMin, endMin: startMin, titleAr: id,
  med: med ? { id, doses: [{ key: '09:00', taken: false }] } : undefined,
}) as unknown as DayTimelineLockedBlock;

describe('nearbyMedBlocks', () => {
  it('lists the tapped medication with its close neighbours in time order', () => {
    const blocks = [block('c', 565), block('a', 540), block('prayer', 545, false), block('late', 900)];
    expect(nearbyMedBlocks(blocks, 'c').map((b) => b.id)).toEqual(['a', 'c']);
    expect(nearbyMedBlocks(blocks, 'late').map((b) => b.id)).toEqual(['late']);
  });

  it('stays closed without a medication', () => {
    expect(nearbyMedBlocks([block('prayer', 545, false)], 'prayer')).toEqual([]);
    expect(nearbyMedBlocks([block('a', 540)], null)).toEqual([]);
  });
});

describe('medication pill on the grid', () => {
  const item: BackgroundGridItem = {
    id: 'med-1', title: 'أوجمنتين أقراص', emoji: '💊', startMin: 540, endMin: 540, durationMin: 0,
    med: { id: 'm1', doses: [{ key: '09:00', taken: false }] },
  };
  const render = (openSheet: ((id: string) => void) | null) => renderToStaticMarkup(
    createElement(MedDoseToggleContext.Provider, { value: vi.fn() },
      createElement(MedDoseSheetContext.Provider, { value: openSheet },
        createElement(BackgroundTimeBlockCard, { item, topPx: 0, language: 'ar', isNow: false }))),
  );

  it('has one 44px button that opens the sheet and no button that logs a dose', () => {
    const html = render(vi.fn());
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('after:h-[44px]');
    expect(html).not.toContain('aria-pressed');
  });

  it('is read-only on days where doses cannot be logged', () => {
    expect(render(null)).not.toContain('<button');
  });
});
