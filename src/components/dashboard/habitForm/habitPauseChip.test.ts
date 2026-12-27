import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HabitPauseControls } from './HabitPauseChip';
import type { DynamicHabit } from '../../../types/rhythm/habits';
import type { HabitPause } from '../../../types/rhythm/waveOne';

const today = '2026-06-10';
const habit: DynamicHabit = {
  id: 'h1', title: 'قراءة', anchor: 'after-fajr', durationMin: 20,
  daysOfWeek: [0, 1, 2, 3, 4, 5, 6], status: 'active', completedDates: [],
};

const render = (patch: Partial<DynamicHabit> = {}, pause?: HabitPause) =>
  renderToStaticMarkup(createElement(HabitPauseControls, {
    habit: { ...habit, ...patch }, today, pause, onHabitDayAction: () => {},
  }));

describe('HabitPauseControls chip', () => {
  it('is a single collapsed chip when nothing is set', () => {
    const html = render();
    expect(html).toContain('توقف العادات');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('min-h-11');
    expect(html).not.toContain('السبب');
    expect(html).not.toContain('aria-haspopup');
    expect(html.match(/<button/g)).toHaveLength(1);
  });

  it('shows the reason and end date while paused', () => {
    const html = render({}, { kind: 'travel', startDate: today, endDate: '2026-06-14' });
    expect(html).toContain('متوقفة · سفر · حتى 14 يونيو');
    expect(html).not.toContain('استئناف');
  });

  it('shows a skip recorded for today', () => {
    expect(render({ dayOutcomes: { [today]: 'skipped' } })).toContain('تم تخطي اليوم');
  });
});
