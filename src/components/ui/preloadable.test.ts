import { readFileSync } from 'node:fs';
import { Suspense, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { preloadable } from './preloadable';

const Day = () => createElement('p', null, 'tomorrow-grid');
const render = (Component: React.FC) =>
  renderToStaticMarkup(createElement(Suspense, { fallback: 'skeleton' }, createElement(Component)));

describe('TomorrowTimeline first tap', () => {
  it('shows the fallback, not a blank, when tapped before the preload', () => {
    const { Component } = preloadable(async () => ({ default: Day }));
    expect(render(Component)).toContain('skeleton');
  });

  it('renders content on the very first render once preloaded', async () => {
    const { Component, preload } = preloadable(async () => ({ default: Day }));
    await preload();
    expect(render(Component)).toBe('<p>tomorrow-grid</p>');
  });

  it('is wired into the schedule card with idle preload and no empty fallback', () => {
    const src = readFileSync('src/components/dashboard/ScheduleAndTasksCard.tsx', 'utf8');
    expect(src).toContain('[loadTasksTabPanel, preloadTomorrow, preloadSpecial]');
    expect(src).toContain('<Suspense fallback={dayFallback}><TomorrowTimeline d={d} />');
  });
});
