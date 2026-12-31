import { afterEach, describe, expect, it } from 'vitest';
import { formatDurationUi, tr } from './i18nLive';

const setLang = (lang: string) => { (globalThis as { document?: unknown }).document = { documentElement: { lang } }; };
const original = (globalThis as { document?: unknown }).document;
afterEach(() => { (globalThis as { document?: unknown }).document = original; });

describe('i18nLive', () => {
  it('stays Arabic unless the page says English', () => {
    setLang('');
    expect(tr('نعم', 'Yes')).toBe('نعم');
    expect(formatDurationUi(90)).toBe('1 س 30 د');
    expect(formatDurationUi(120)).toBe('2 س');
    expect(formatDurationUi(45)).toBe('45 د');
  });

  it('writes compact English durations', () => {
    setLang('en');
    expect(tr('نعم', 'Yes')).toBe('Yes');
    expect(formatDurationUi(90)).toBe('1h 30m');
    expect(formatDurationUi(120)).toBe('2h');
    expect(formatDurationUi(45)).toBe('45m');
  });
});
