import { describe, expect, it } from 'vitest';
import { formatTime24To12h } from './formatting';

describe('formatTime24To12h (ar)', () => {
  it('12h Arabic ص/م', () => {
    expect(formatTime24To12h('00:00', 'ar')).toBe('12:00 ص');
    expect(formatTime24To12h('12:00', 'ar')).toBe('12:00 م');
    expect(formatTime24To12h('23:55', 'ar')).toBe('11:55 م');
    expect(formatTime24To12h('09:05', 'ar')).toBe('09:05 ص');
    expect(formatTime24To12h('', 'ar')).toBe('');
  });
});
