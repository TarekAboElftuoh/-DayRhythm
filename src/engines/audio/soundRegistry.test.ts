import { describe, expect, it } from 'vitest';
import { EMOJI_TO_SOUND_FAMILY, SOUND_FAMILIES, resolveSoundFamily } from './soundRegistry';

describe('soundRegistry', () => {
  it('has 19 families', () => {
    expect(SOUND_FAMILIES).toHaveLength(19);
  });

  it('maps habit kind to habit_done', () => {
    expect(resolveSoundFamily({ kind: 'habit' })).toBe('habit_done');
  });

  it.each([
    ['🌙', 'prayer'], ['📖', 'focus'], ['🔥', 'movement'], ['☕', 'meeting'],
    ['🎮', 'habit_done'], ['🌱', 'habit_done'], ['☀️', 'noon_sun'], ['😴', 'sleep'],
  ])('emoji %s -> %s', (emoji, family) => {
    expect(resolveSoundFamily({ emoji })).toBe(family);
  });

  it('falls back to general', () => {
    expect(resolveSoundFamily({ emoji: '🧪' })).toBe('general');
  });

  it('every mapped emoji targets a known family', () => {
    for (const f of Object.values(EMOJI_TO_SOUND_FAMILY)) expect(SOUND_FAMILIES).toContain(f);
  });
});
