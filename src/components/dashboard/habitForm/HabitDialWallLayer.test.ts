import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HabitDialWallLayer } from './HabitDialWallLayer';
import type { DialWallBand } from './dialWalls';

const HATCH_ID = 'dial-hatch';
const renderBands = (bands: ReadonlyArray<DialWallBand>) =>
  renderToStaticMarkup(
    React.createElement(
      'svg',
      null,
      React.createElement('defs', null, React.createElement('pattern', { id: HATCH_ID })),
      React.createElement(HabitDialWallLayer, { bands, hatchId: HATCH_ID }),
    ),
  );

describe('HabitDialWallLayer', () => {
  it('renders rest kinds as full-opacity hatched wedges with 190ms opacity transition', () => {
    const html = renderBands([
      { kind: 'sleep', from: 0, to: 300 },
      { kind: 'suhoor', from: 260, to: 290 },
      { kind: 'postFajrRest', from: 340, to: 390 },
      { kind: 'nap', from: 810, to: 855 },
    ]);
    expect(html.match(/<path /g)?.length).toBe(4);
    expect(html).toContain(`fill="url(#${HATCH_ID})"`);
    expect(html).toContain('fill-opacity="1"');
    expect(html).toContain('transition:opacity 190ms ease-out');
    expect(html).not.toContain('stroke-dasharray');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('transition-all');
    expect(html).not.toContain('backdrop-filter');
  });

  it('renders habit walls as lighter hatched wedges without dashed rim arcs', () => {
    const html = renderBands([{ kind: 'habit', from: 1200, to: 1230 }]);
    expect(html.match(/<path /g)?.length).toBe(1);
    expect(html).toContain(`fill="url(#${HATCH_ID})"`);
    expect(html).toContain('fill-opacity="0.2"');
    expect(html).toContain('Z"');
    expect(html).not.toContain('stroke-dasharray');
    expect(html).not.toContain('NaN');
  });

  it('renders an empty group when there are no bands', () => {
    expect(renderBands([])).toBe(`<svg><defs><pattern id="${HATCH_ID}"></pattern></defs><g></g></svg>`);
  });
});
