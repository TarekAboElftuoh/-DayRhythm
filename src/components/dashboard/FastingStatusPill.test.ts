import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { FastingStatusPill } from './FastingStatusPill';

const render = (isFastingToday: boolean) =>
  renderToStaticMarkup(
    React.createElement(FastingStatusPill, {
      isFastingToday, autoFastToday: true, fastingReasonAr: '', onChangeFastingOverride: vi.fn(),
    })
  );

describe('FastingStatusPill', () => {
  it('keeps the break-fast action off the face while fasting', () => {
    const html = render(true);
    expect(html).not.toContain('إفطار اليوم');
    expect(html).toContain('aria-expanded="false"');
  });

  it('keeps resuming the fast one tap away', () => {
    expect(render(false)).toContain('العودة للصيام');
  });
});
