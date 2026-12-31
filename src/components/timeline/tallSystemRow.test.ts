import { describe, expect, it } from 'vitest';
import type { BackgroundGridItem, PositionedSlice } from './types';
import { buildPuzzleViews, TALL_ROW_PX } from './usePuzzleLayout';

const system = (id: string, topPx: number): PositionedSlice<BackgroundGridItem> => ({
  key: id, topPx, heightPx: 20, startMin: topPx, endMin: topPx,
  data: { id, title: id, emoji: '💧', startMin: topPx, endMin: topPx } as BackgroundGridItem,
}) as PositionedSlice<BackgroundGridItem>;
const heights = (views: ReturnType<typeof buildPuzzleViews>) => views.systemCards.map((c) => c.slice.heightPx);

describe('two small items sharing a row', () => {
  it('get a second line for their times when there is room under them', () => {
    expect(heights(buildPuzzleViews([], [], [system('a', 100), system('b', 110)]))).toEqual([TALL_ROW_PX, TALL_ROW_PX]);
  });

  it('stay one line when a later item or a locked block starts right under them', () => {
    expect(heights(buildPuzzleViews([], [], [system('a', 100), system('b', 110), system('c', 135)]))).toEqual([20, 20, 20]);
    expect(heights(buildPuzzleViews([], [], [system('a', 100), system('b', 110)], [130]))).toEqual([20, 20]);
  });

  it('leave a lone item on one line', () => {
    expect(heights(buildPuzzleViews([], [], [system('a', 100)]))).toEqual([20]);
  });
});
