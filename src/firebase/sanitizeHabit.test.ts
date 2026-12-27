import { describe, expect, it } from 'vitest';
import type { DynamicHabit } from '../types/dayrhythm';
import { sanitizeDynamicHabit } from './sanitizeHabit';

const base: DynamicHabit = { id: 'hab_1', title: 'قراءة', status: 'active', anchor: 'after-dhuhr', durationMin: 20, completedDates: [] };
const withMagnet = (magnet: unknown, extra: Partial<DynamicHabit> = {}) =>
  sanitizeDynamicHabit({ ...base, ...extra, magnet: magnet as DynamicHabit['magnet'] });

describe('sanitizeDynamicHabit magnet', () => {
  it('survives two saves, including a JSON round trip', () => {
    const magnet = { period: 'sun-noon', edge: 'before', offsetMin: 10 } as const;
    const once = withMagnet(magnet);
    expect(sanitizeDynamicHabit(JSON.parse(JSON.stringify(once))).magnet).toEqual(magnet);
  });

  it('drops invalid magnets', () => {
    for (const bad of [null, 'dhuhr', {}, { period: 'sunrise', edge: 'after' }, { period: 'dhuhr', edge: 'during' }]) {
      expect('magnet' in withMagnet(bad)).toBe(false);
    }
  });

  it('keeps the offset within 0–60 to the minute, omitting zero', () => {
    const offset = (offsetMin: unknown) => withMagnet({ period: 'asr', edge: 'after', offsetMin }).magnet?.offsetMin;
    expect(offset(12)).toBe(12);
    expect(offset(2)).toBe(2);
    expect(offset(500)).toBe(60);
    expect(offset(-5)).toBeUndefined();
    expect(offset('15')).toBeUndefined();
  });

  it('drops the magnet when a fixed time is set', () => {
    expect('magnet' in withMagnet({ period: 'asr', edge: 'after' }, { fixedTime24: '10:00' })).toBe(false);
  });

  it('leaves habits saved without a magnet unchanged', () => {
    expect(sanitizeDynamicHabit(base)).toEqual(base);
  });
});
