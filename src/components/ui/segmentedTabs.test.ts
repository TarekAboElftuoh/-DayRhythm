import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SegmentedTabs, type SegmentedTabsProps } from './SegmentedTabs';

const tabs: SegmentedTabsProps['tabs'] = [
  { id: 'day', label: 'اليوم' },
  {
    id: 'week',
    label: 'الأسبوع',
    ariaLabel: 'عرض الأسبوع',
    Icon: () => createElement('svg'),
    badge: createElement('bdi', { dir: 'ltr' }, '2'),
  },
];

function render(overrides: Partial<SegmentedTabsProps> = {}) {
  return renderToStaticMarkup(createElement(SegmentedTabs, {
    tabs, value: 'week', onChange: vi.fn(), layoutId: 'schedule', ariaLabel: 'الفترة', ...overrides,
  }));
}

describe('SegmentedTabs', () => {
  it('renders a named tablist and one selected pill', () => {
    const html = render();
    expect(html).toContain('role="tablist" aria-label="الفترة"');
    expect(html).toContain('role="tab" aria-selected="false" tabindex="-1"');
    expect(html).toContain('aria-label="عرض الأسبوع" aria-selected="true" tabindex="0"');
    expect(html.match(/bg-\[var\(--dr-aqua\)\]\/12/g)).toHaveLength(1);
    expect(html).toContain('text-[var(--dr-ink-on-wash)]');
  });

  it('renders the optional icon, badge and compact styling', () => {
    const html = render({ compact: true, className: 'custom-tabs' });
    expect(html).toContain('custom-tabs');
    expect(html).toContain('min-h-11 min-w-11');
    expect(html).toContain('px-2 text-xs max-sm:text-[13px] max-sm:leading-[20px] max-sm:font-normal');
    expect(html).toContain('<svg></svg>');
    expect(html).toContain('<bdi dir="ltr">2</bdi>');
  });

  it('keeps the first tab reachable when the value is missing', () => {
    const html = render({ value: 'missing' });
    expect(html).toContain('aria-selected="false" tabindex="0"');
    expect(html).not.toContain('aria-selected="true"');
    expect(html).not.toContain('bg-[var(--dr-aqua)]/12');
  });

  it('renders no tabs when the list is empty', () => {
    expect(render({ tabs: [] })).not.toContain('role="tab"');
  });
});
