import { describe, expect, it } from 'vitest';
import { findExactEventMatch } from './calendarMatch';
import { buildChatCacheKey } from './routes/geminiChatHelpers';

const event = (id: string, summary: string, date: string) => ({ id, summary, start: { dateTime: `${date}T10:00:00+02:00` } });

describe('calendar title match', () => {
  const items = [event('a', 'Dinner after gym', '2026-12-31'), event('b', '🏋️ Gym', '2026-12-31'), event('c', 'Gym', '2027-01-01')];

  it('takes only the event with the same title on the same day', () => {
    expect(findExactEventMatch(items, 'Gym', '2026-12-31')?.id).toBe('b');
  });

  it('gives up when nothing or more than one matches', () => {
    expect(findExactEventMatch(items, 'Dinner', '2026-12-31')).toBeUndefined();
    expect(findExactEventMatch([...items, event('d', 'gym', '2026-12-31')], 'Gym', '2026-12-31')).toBeUndefined();
    expect(findExactEventMatch(undefined, 'Gym', '2026-12-31')).toBeUndefined();
  });
});

describe('chat cache key', () => {
  it('differs between accounts for the same question', () => {
    const payload = { message: 'hello' };
    expect(buildChatCacheKey(payload, [], 'u1')).not.toBe(buildChatCacheKey(payload, [], 'u2'));
  });
});
