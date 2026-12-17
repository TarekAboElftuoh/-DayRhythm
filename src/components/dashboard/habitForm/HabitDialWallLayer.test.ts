import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HabitDialWallLayer } from './HabitDialWallLayer';
import type { DialWallBand } from './dialWalls';

const renderBands = (bands: ReadonlyArray<DialWallBand>) =>
  renderToStaticMarkup(React.createElement('svg', null, React.createElement(HabitDialWallLayer, { bands })));

describe('HabitDialWallLayer', () => {
  it('renders rest kinds with the dial notch token and 190ms opacity transition', () => {
    const html = renderBands([
      { kind: 'sleep', from: 0, to: 300 },
      { kind: 'suhoor', from: 260, to: 290 },
      { kind: 'postFajrRest', from: 340, to: 390 },
      { kind: 'nap', from: 810, to: 855 },
    ]);
    expect(html.match(/<path /g)?.length).toBe(4);
    expect(html).toContain('fill="var(--dr-dial-notch)"');
    expect(html).toContain('fill-opacity="0.3"');
    expect(html).toContain('transition:opacity 190ms ease-out');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('transition-all');
    expect(html).not.toContain('backdrop-filter');
  });

  it('draws no other-habit walls: no dashed rim, no stray dots, rest bands untouched', () => {
    const habitsOnly = renderBands([{ kind: 'habit', from: 1200, to: 1230 }, { kind: 'habit', from: 352, to: 357 }]);
    expect(habitsOnly).toBe('<svg><g></g></svg>');
    const mixed = renderBands([{ kind: 'sleep', from: 0, to: 300 }, { kind: 'habit', from: 1050, to: 1055 }]);
    expect(mixed.match(/<path /g)?.length).toBe(1);
    expect(mixed).not.toContain('stroke');
    expect(mixed).not.toContain('stroke-dasharray');
  });

  it('renders an empty group when there are no bands', () => {
    expect(renderBands([])).toBe('<svg><g></g></svg>');
  });
});
