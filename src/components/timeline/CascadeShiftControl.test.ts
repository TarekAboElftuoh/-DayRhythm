import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import * as scrub from '../ui/scrub/RangeScrub';
import * as haptics from '../../services/hapticBridge';
import { CascadeShiftControl } from './CascadeShiftControl';
import { TimelineFilterBar } from './TimelineFilterBar';

afterEach(() => vi.restoreAllMocks());

it.each([
  [35, '35 د', '<bdi dir="ltr">+35</bdi> د'],
  [75, '1 س 15 د', '<bdi dir="ltr">+1</bdi> س <bdi dir="ltr">15</bdi> د'],
  [120, '2 س', '<bdi dir="ltr">+2</bdi> س'],
])('renders the accessible slider and live amount at %i minutes', (shiftMin, spoken, amount) => {
  const html = renderToStaticMarkup(createElement(CascadeShiftControl, { shiftMin, disabled: false, onChange: vi.fn() }));
  expect(html).toContain('role="slider"');
  expect(html).toContain('dir="rtl"');
  expect(html).toContain('aria-valuemin="5"');
  expect(html).toContain('aria-valuemax="120"');
  expect(html).toContain(`aria-valuenow="${shiftMin}"`);
  expect(html).toContain(`aria-valuetext="${spoken}"`);
  expect(html).toContain(amount);
  expect(html).not.toContain('aria-pressed="true"');
});

it('selects just the matching preset and forwards changed steps while enabled', () => {
  const haptic = vi.spyOn(haptics, 'haptic').mockImplementation(() => {});
  const range = vi.spyOn(scrub, 'RangeScrub');
  const onChange = vi.fn();
  const html = renderToStaticMarkup(createElement(CascadeShiftControl, { shiftMin: 10, disabled: false, onChange }));
  expect(html).toMatch(/aria-pressed="true"[^>]*><bdi dir="ltr">10<\/bdi>/);
  expect(html.match(/aria-pressed="false"/g)).toHaveLength(2);
  const rangeProps = range.mock.lastCall?.[0];
  expect(rangeProps).toMatchObject({ rtl: true, step: 5 });
  rangeProps?.onChange(10);
  rangeProps?.onChange(35);
  expect(onChange).toHaveBeenCalledExactlyOnceWith(35);
  expect(haptic).toHaveBeenCalledExactlyOnceWith('tick');

  const disabledHtml = renderToStaticMarkup(createElement(CascadeShiftControl, { shiftMin: 30, disabled: true, onChange }));
  expect(disabledHtml.match(/disabled=""/g)).toHaveLength(3);
  range.mock.lastCall?.[0].onChange(35);
  expect(onChange).toHaveBeenCalledTimes(1);
});

it('renders named 44px mobile toolbar actions and keeps their desktop text', () => {
  const html = renderToStaticMarkup(createElement(TimelineFilterBar, {
    listOnly: false, viewMode: 'grid', language: 'ar', onViewModeChange: vi.fn(),
    showBackgroundEvents: true, onToggleBackground: vi.fn(), unplacedCount: 2, onOpenAutoPlace: vi.fn(),
    canCascade: true, onOpenCascade: vi.fn(),
  }));
  expect(html).toMatch(/aria-label="إزاحة المواعيد المرنة"[^>]*h-11 min-w-11/);
  expect(html).toMatch(/aria-label="مواعيد النظام" aria-pressed="true"[^>]*h-11 min-w-11/);
  // Phones show the label too: an icon alone does not say what it does.
  expect(html).toContain('<span>إزاحة</span>');
  expect(html).toContain('class="sm:hidden">النظام</span>');
  expect(html).toContain('class="hidden sm:inline">مواعيد النظام</span>');
  expect(html).not.toContain('تحتاج توظيف');
});
