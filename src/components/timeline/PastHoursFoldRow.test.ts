import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  computePastFoldOffset,
  PAST_FOLD_BREATHING_PX,
  PAST_FOLD_THRESHOLD_PX,
  PastHoursFoldRow,
} from './PastHoursFoldRow';

describe('computePastFoldOffset', () => {
  it('folds elapsed hours above Now when past exceeds threshold', () => {
    const res = computePastFoldOffset(260, false, false);
    expect(res).toEqual({
      canFoldPast: true,
      pastFolded: true,
      foldOffsetPx: 260 - PAST_FOLD_BREATHING_PX,
    });
  });

  it('unfolds when user toggles showPast true', () => {
    const res = computePastFoldOffset(260, false, true);
    expect(res).toEqual({
      canFoldPast: true,
      pastFolded: false,
      foldOffsetPx: 0,
    });
  });

  it('never folds on future days or near midnight', () => {
    expect(computePastFoldOffset(300, true, false)).toEqual({
      canFoldPast: false,
      pastFolded: false,
      foldOffsetPx: 0,
    });
    expect(computePastFoldOffset(PAST_FOLD_THRESHOLD_PX, false, false)).toEqual({
      canFoldPast: false,
      pastFolded: false,
      foldOffsetPx: 0,
    });
  });
});

describe('PastHoursFoldRow', () => {
  it('renders 44px Arabic "ما مضى" toggle with collapsed and expanded states', () => {
    const collapsed = renderToStaticMarkup(
      React.createElement(PastHoursFoldRow, {
        language: 'ar',
        pastFolded: true,
        clampedNow: 8 * 60 + 10,
        pastItemCount: 2,
        onToggle: () => {},
      }),
    );
    expect(collapsed).toContain('ما مضى');
    expect(collapsed).toContain('إظهار');
    expect(collapsed).toContain('aria-expanded="false"');
    expect(collapsed).toContain('min-h-[44px]');

    const expanded = renderToStaticMarkup(
      React.createElement(PastHoursFoldRow, {
        language: 'ar',
        pastFolded: false,
        clampedNow: 8 * 60 + 10,
        pastItemCount: 0,
        onToggle: () => {},
      }),
    );
    expect(expanded).toContain('إخفاء');
    expect(expanded).toContain('aria-expanded="true"');
  });
});
