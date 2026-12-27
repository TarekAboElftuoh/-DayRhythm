import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { WeekStrip, type WeekCell } from './WeekStrip';

const cells: WeekCell[] = [
  { dateIso: '2026-12-01', dayLabel: 'ث', dayOfMonth: 1, state: 'skipped' },
  { dateIso: '2026-12-02', dayLabel: 'ر', dayOfMonth: 2, state: 'off' },
  { dateIso: '2026-12-03', dayLabel: 'اليوم', dayOfMonth: 3, state: 'pending', isToday: true },
];

describe('WeekStrip', () => {
  it('keeps a manually skipped past day enabled with >=44px target and RTL Arabic bdi markup while disabling off days', () => {
    const html = renderToStaticMarkup(React.createElement(WeekStrip, { cells, onToggle: vi.fn() }));
    const buttons = html.match(/<button[\s\S]*?<\/button>/g) ?? [];
    expect(buttons).toHaveLength(3);

    // Skipped past day: enabled, >=44px height, Arabic label + bdi day number
    expect(buttons[0]).not.toContain('disabled=""');
    expect(buttons[0]).toContain('min-h-[44px]');
    expect(buttons[0]).toContain('متخطى');
    expect(buttons[0]).toContain('<bdi dir="ltr">1</bdi>');

    // Off day: remains disabled
    expect(buttons[1]).toContain('disabled=""');
  });

  it('invokes onToggle with the past skipped dateIso when selected', () => {
    const onToggle = vi.fn();
    const el = WeekStrip({ cells, onToggle });
    const rowChildren = (el.props as { children: React.ReactElement[] }).children;
    const skippedBtnProps = rowChildren[0].props as { disabled: boolean; onClick: () => void };
    expect(skippedBtnProps.disabled).toBe(false);
    skippedBtnProps.onClick();
    expect(onToggle).toHaveBeenCalledExactlyOnceWith('2026-12-01');
  });
});
