// @vitest-environment happy-dom
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HabitMagnet, HabitMagnetPeriod } from '../../../types/dayrhythm';
import { magnetPeriodLabelAr } from '../../../engines/rhythm/habitMagnet';
import { MagnetRangePicker } from './MagnetRangePicker';
import type { MagnetPeriodOption } from './useHabitMagnets';

const DAY: HabitMagnetPeriod[] = ['wake', 'fajr', 'sun-morning', 'dhuhr', 'sun-noon', 'asr', 'sun-evening', 'maghrib', 'isha', 'sleep'];
const optionsOf = (ids: HabitMagnetPeriod[]): MagnetPeriodOption[] =>
  ids.map((period) => ({ period, labelAr: magnetPeriodLabelAr(period), rangeAr: '' }));

const picker = (magnet: HabitMagnet, onChange: (magnet: HabitMagnet) => void, ids = DAY) =>
  createElement(MagnetRangePicker, { magnet, periods: optionsOf(ids), slot: undefined, onChange });
const trigger = () => within(screen.getByRole('group', { name: 'ينتهي عند' })).getByRole('button', { name: /^ينتهي عند:/ });
const choose = (label: string) => {
  fireEvent.click(trigger());
  fireEvent.click(screen.getByRole('option', { name: label }));
};

afterEach(cleanup);

describe('MagnetRangePicker', () => {
  it('offers "بدون" and every later anchor, in day order', () => {
    render(picker({ period: 'wake', edge: 'after' }, vi.fn()));
    fireEvent.click(trigger());
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['بدون', ...DAY.slice(1).map((p) => magnetPeriodLabelAr(p))]);
    expect(screen.getByRole('option', { name: 'بدون' }).getAttribute('aria-selected')).toBe('true');
  });

  it('sets the end, then "بدون" clears it with its offset and keeps the link', () => {
    const onChange = vi.fn();
    const start: HabitMagnet = { period: 'wake', edge: 'after', offsetMin: 5 };
    const { rerender } = render(picker(start, onChange));
    choose(magnetPeriodLabelAr('sleep'));
    expect(onChange).toHaveBeenLastCalledWith({ ...start, untilPeriod: 'sleep' });

    rerender(picker({ ...start, untilPeriod: 'sleep', untilOffsetMin: 10 }, onChange));
    expect(trigger().textContent).toBe(magnetPeriodLabelAr('sleep'));
    choose('بدون');
    expect(onChange).toHaveBeenLastCalledWith(start);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('keeps Escape to itself before the list has taken focus', () => {
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    render(picker({ period: 'wake', edge: 'after' }, vi.fn()));
    fireEvent.click(trigger());
    fireEvent.keyDown(trigger(), { key: 'Escape' });
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(onWindowKey).not.toHaveBeenCalled();
    window.removeEventListener('keydown', onWindowKey);
  });

  it('still names a saved end that is not offered today', () => {
    render(picker({ period: 'wake', edge: 'after', untilPeriod: 'sun-noon' }, vi.fn(), DAY.filter((p) => p !== 'sun-noon')));
    expect(trigger().textContent).toBe(magnetPeriodLabelAr('sun-noon'));
  });

  it('is hidden for a "before" link and when nothing comes later', () => {
    const { container, rerender } = render(picker({ period: 'asr', edge: 'before' }, vi.fn()));
    expect(container.innerHTML).toBe('');
    rerender(picker({ period: 'sleep', edge: 'after' }, vi.fn()));
    expect(container.innerHTML).toBe('');
  });
});
