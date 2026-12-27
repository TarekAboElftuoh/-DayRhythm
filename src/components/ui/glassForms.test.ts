import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { GlassAccordion } from './GlassAccordion';
import { GlassCheckbox } from './GlassCheckbox';
import { GlassCounter } from './GlassCounter';
import { GlassInput } from './GlassInput';
import { GlassSelect } from './GlassSelect';
import { GlassSelectList } from './GlassSelectList';
import { GlassSlider } from './GlassSlider';
import { keyValue } from './scrub/scrubMath';

const noop = vi.fn();
const options = [{ id: 'a', label: 'أولوية' }, { id: 'b', label: 'نوم' }];

describe('slider keys', () => {
  it('flips only Left and Right in RTL', () => {
    expect(keyValue('ArrowRight', 50, 0, 100, 5, true)).toBe(45);
    expect(keyValue('ArrowRight', 50, 0, 100, 5, false)).toBe(55);
    expect(keyValue('ArrowUp', 50, 0, 100, 5, true)).toBe(55);
    expect(keyValue('ArrowDown', 50, 0, 100, 5, true)).toBe(45);
  });

  it('jumps to the ends, stays in range and ignores other keys', () => {
    expect(keyValue('Home', 50, 10, 100, 5)).toBe(10);
    expect(keyValue('End', 50, 10, 100, 5)).toBe(100);
    expect(keyValue('ArrowUp', 100, 10, 100, 5)).toBe(100);
    expect(keyValue('Enter', 50, 10, 100, 5)).toBeNull();
  });
});

describe('GlassCheckbox', () => {
  it('is a named 44px checkbox with a tone', () => {
    const html = renderToStaticMarkup(createElement(GlassCheckbox, { checked: true, onChange: noop, ariaLabel: 'إتمام', tone: 'danger' }));
    expect(html).toContain('role="checkbox" aria-checked="true" aria-label="إتمام"');
    expect(html).toContain('glass-check--danger');
    expect(html).toContain('size-11');
  });
});

describe('GlassInput', () => {
  const render = (props: { value?: string; clearable?: boolean; error?: string } = {}) =>
    renderToStaticMarkup(createElement(GlassInput, { value: '', onValueChange: noop, ...props }));

  it('sets an explicit type and 16px phone text on a bare input', () => {
    const html = render();
    expect(html).toContain('type="text"');
    expect(html).toContain('bg-transparent');
    expect(html).toContain('text-base');
    expect(html).toContain('min-h-12');
  });

  it('offers clear only when there is something to clear', () => {
    expect(render({ clearable: true })).not.toContain('aria-label="مسح"');
    expect(render({ clearable: true, value: 'x' })).toContain('aria-label="مسح"');
  });

  it('announces an error and marks the field', () => {
    const html = render({ error: 'مطلوب' });
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('data-invalid="true"');
    expect(html).toContain('role="alert"');
  });
});

describe('GlassCounter and GlassSlider', () => {
  it('rolls only digits inside an LTR run', () => {
    const html = renderToStaticMarkup(createElement(GlassCounter, { text: '40%' }));
    expect(html).toContain('<bdi dir="ltr"');
    expect(html).toContain('<span class="sr-only">40%</span>');
    expect(html.match(/glass-counter__col/g)).toHaveLength(2);
    expect(html).toContain('translateY(-40%)');
  });

  it('keeps the unit outside the LTR number and speaks both', () => {
    const html = renderToStaticMarkup(createElement(GlassSlider, { label: 'الفاصل', value: 2, min: 1, max: 6, unit: 'ث', onChange: noop }));
    expect(html).toContain('<bdi dir="ltr" class="font-mono-tabular">2</bdi><span>ث</span>');
    expect(html).toContain('aria-valuetext="2 ث"');
    expect(html).not.toContain('inert');
  });

  it('is inert when disabled', () => {
    const html = renderToStaticMarkup(createElement(GlassSlider, { label: 'x', value: 2, min: 1, max: 6, disabled: true, onChange: noop }));
    expect(html).toContain('inert=""');
  });
});

describe('GlassSelect', () => {
  it('names the closed trigger with its current value', () => {
    const html = renderToStaticMarkup(createElement(GlassSelect<string>, { label: 'تصنيف', value: 'b', options, onChange: noop }));
    expect(html).toContain('aria-haspopup="listbox" aria-expanded="false" aria-label="تصنيف: نوم"');
  });

  it('keeps one tab stop on the selected option', () => {
    const html = renderToStaticMarkup(createElement(GlassSelectList<string>, { label: 'تصنيف', value: 'b', options, onSelect: noop, onClose: noop }));
    expect(html).toContain('role="listbox"');
    expect(html).toContain('aria-selected="false" tabindex="-1"');
    expect(html).toContain('aria-selected="true" tabindex="0"');
  });
});

describe('GlassAccordion', () => {
  const render = (defaultOpen: boolean) =>
    renderToStaticMarkup(createElement(GlassAccordion, { title: 'خيارات', defaultOpen, children: 'المحتوى' }));

  it('is inert and unmounted until first opened', () => {
    expect(render(false)).toContain('inert="" data-open="false"');
    expect(render(false)).not.toContain('المحتوى');
    expect(render(true)).toContain('data-open="true"');
    expect(render(true)).toContain('المحتوى');
  });
});
