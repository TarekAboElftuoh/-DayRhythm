import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GlassActionButton, type GlassActionStatus } from './GlassActionButton';
import { GlassButton } from './GlassButton';
import { GlassButtonGroup } from './GlassButtonGroup';
import { nextRovingIndex } from './rovingIndex';
import { SegmentPill } from './SegmentedTabs';

const icon = createElement('svg');

describe('nextRovingIndex', () => {
  it('moves toward the start with the right arrow in RTL, and wraps', () => {
    expect(nextRovingIndex('ArrowRight', 0, 3, true)).toBe(2);
    expect(nextRovingIndex('ArrowLeft', 2, 3, true)).toBe(0);
    expect(nextRovingIndex('ArrowRight', 0, 3, false)).toBe(1);
    expect(nextRovingIndex('ArrowLeft', 0, 3, false)).toBe(2);
  });

  it('jumps to the ends and ignores other keys or an empty row', () => {
    expect(nextRovingIndex('Home', 2, 3, true)).toBe(0);
    expect(nextRovingIndex('End', 0, 3, true)).toBe(2);
    expect(nextRovingIndex('Enter', 0, 3, true)).toBeNull();
    expect(nextRovingIndex('Home', 0, 0, true)).toBeNull();
  });
});

describe('GlassButton icon', () => {
  const render = (iconPosition?: 'start' | 'end') =>
    renderToStaticMarkup(createElement(GlassButton, { icon, iconPosition }, 'حفظ'));

  it('sits on the logical start by default and can move to the end', () => {
    expect(render()).toMatch(/<svg><\/svg><\/span>حفظ<\/button>/);
    expect(render('end')).toMatch(/>حفظ<span aria-hidden="true"[^>]*><svg>/);
  });

  it('adds no wrapper when there is no icon', () => {
    expect(renderToStaticMarkup(createElement(GlassButton, null, 'حفظ'))).toMatch(/">حفظ<\/button>$/);
  });
});

describe('GlassActionButton', () => {
  const labels = { idle: 'حذف', pending: 'جارٍ الحذف', success: 'تم' };
  const render = (status: GlassActionStatus) =>
    renderToStaticMarkup(createElement(GlassActionButton, { status, labels, variant: 'primary' }));

  it('reserves every label and shows only the current one', () => {
    const html = render('idle');
    expect(html.match(/aria-hidden="true" class="invisible/g)).toHaveLength(3);
    expect(html).toContain('aria-busy="false"');
    expect(html).toContain('<span role="status" class="sr-only"></span>');
  });

  it('stays focusable while pending and announces the label', () => {
    const html = render('pending');
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain('disabled=""');
    expect(html).toContain('<span role="status" class="sr-only">جارٍ الحذف</span>');
  });

  it('falls back to the idle label for a status without one', () => {
    expect(render('error')).toMatch(/opacity:1[^>]*>حذف<\/span>/);
  });
});

describe('toolbar and rim', () => {
  it('names the toolbar', () => {
    const html = renderToStaticMarkup(
      createElement(GlassButtonGroup, { label: 'أدوات', children: createElement('button', null, 'أ') }),
    );
    expect(html).toContain('role="toolbar" aria-label="أدوات"');
  });

  it('puts the specular rim on the selected pill', () => {
    expect(renderToStaticMarkup(createElement(SegmentPill, { layoutId: 'x' }))).toContain('dr-rim');
  });
});
