import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BusyBands } from './BusyBands';

describe('BusyBands (F10 calmer task scale)', () => {
  const html = renderToStaticMarkup(
    React.createElement(BusyBands, {
      anchors: [
        { kind: 'sleep', startMin: 0, endMin: 300 },
        { kind: 'prayer', startMin: 714, endMin: 734 },
      ],
      busy: [{ id: 't1', startMin: 600, endMin: 660 }],
    }),
  );

  it('draws busy time and prayers as the quiet hatch, never amber', () => {
    expect(html).not.toMatch(/amber|251 191 36/);
    expect(html.match(/repeating-linear-gradient/g)?.length).toBe(2);
  });

  it('keeps all three band kinds', () => {
    for (const band of ['sleep', 'busy', 'prayer']) expect(html).toContain(`data-band="${band}"`);
  });
});
