import { describe, expect, it } from 'vitest';
import { splitLinks } from './LinkifiedText';

const hrefs = (text: string) => splitLinks(text).flatMap((s) => (s.href ? [s.href] : []));

describe('splitLinks', () => {
  it('links http and https URLs and keeps the surrounding text', () => {
    expect(splitLinks('راجع https://example.com/a?b=1 ثم http://test.dev')).toEqual([
      { text: 'راجع ' },
      { text: 'https://example.com/a?b=1', href: 'https://example.com/a?b=1' },
      { text: ' ثم ' },
      { text: 'http://test.dev', href: 'http://test.dev' },
    ]);
  });

  it('leaves trailing punctuation outside the link, keeping balanced parentheses', () => {
    expect(splitLinks('(https://a.com/x)، تمام')).toEqual([
      { text: '(' },
      { text: 'https://a.com/x', href: 'https://a.com/x' },
      { text: ')،' },
      { text: ' تمام' },
    ]);
    expect(hrefs('https://en.wikipedia.org/wiki/A_(b).')).toEqual(['https://en.wikipedia.org/wiki/A_(b)']);
  });

  it('never links javascript:, data: or other schemes', () => {
    for (const bad of ['javascript:alert(1)', 'JavaScript://%0Aalert(1)', 'data:text/html,<b>x</b>', 'file:///etc/passwd', 'www.example.com', 'https://']) {
      expect(hrefs(bad)).toEqual([]);
      expect(splitLinks(bad).map((s) => s.text).join('')).toBe(bad);
    }
  });
});
