import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AnchorWhisper } from './AnchorWhisper';

const text = 'وقت صلاة الظهر';

describe('AnchorWhisper', () => {
  it('reserves the RTL warning row before showing a conflict', () => {
    const html = renderToStaticMarkup(createElement(AnchorWhisper, { show: false, text }));
    expect(html).toContain('dir="rtl" class="min-h-11"');
    expect(html).toContain('<span role="status" class="sr-only"></span>');
    expect(html).not.toContain(text);
    expect(html).not.toContain('<button');
  });

  it('announces a warning and offers a full-size nudge target when available', () => {
    const html = renderToStaticMarkup(createElement(AnchorWhisper, { show: true, text, onNudge: () => {} }));
    expect(html).toContain(`<span role="status" class="sr-only">${text}</span>`);
    expect(html).toMatch(/<button[^>]*class="[^"]*min-h-11/);
    expect(html).toContain('انقل بعدها');
  });

  it('shows a plain warning when there is no nudge action', () => {
    const html = renderToStaticMarkup(createElement(AnchorWhisper, { show: true, text }));
    expect(html).toMatch(new RegExp(`<p[^>]*>${text}</p>`));
    expect(html).not.toContain('<button');
  });
});
