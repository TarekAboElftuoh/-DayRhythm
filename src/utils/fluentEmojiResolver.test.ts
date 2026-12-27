import { describe, expect, it } from 'vitest';
import { FLUENT_3D_KEY_LIST, FLUENT_3D_KEYS } from './fluentEmojiKeys';
import { coerceToBundled, DEFAULT_BUNDLED_EMOJI, emojiKeyFor, resolveFluentEmoji } from './fluentEmojiResolver';

describe('fluentEmojiResolver', () => {
  it('ships 112 unique bundled Fluent 3D keys', () => {
    expect(FLUENT_3D_KEY_LIST.length).toBe(112);
    expect(FLUENT_3D_KEYS.size).toBe(112);
  });

  it('resolves full key -> strip FE0F -> base codepoint (ZWJ & skin tone) -> null', () => {
    expect(emojiKeyFor('🕌')).toBe('1f54c');
    expect(emojiKeyFor('☀️')).toBe('2600');
    expect(emojiKeyFor('🏋🏽‍♂️')).toBe('1f3cb');
    expect(emojiKeyFor('🏃🏾‍♀️')).toBe('1f3c3');
    expect(emojiKeyFor('1f4a7')).toBe('1f4a7');
    expect(emojiKeyFor('🦄')).toBeNull();
    expect(emojiKeyFor('')).toBeNull();
    expect(emojiKeyFor(null)).toBeNull();
  });

  it('maps pushpin and magnet variants to bundled Fluent 3D assets', () => {
    expect(emojiKeyFor('📌')).toBe('1f4cd');
    expect(emojiKeyFor('🧲')).toBe('1f517');
    expect(resolveFluentEmoji('🧲').assetUrl).toContain('fluent-3d/1f517.png');
  });

  it('resolves lightbulb and party popper to their own bundled assets instead of sparkles', () => {
    expect(emojiKeyFor('💡')).toBe('1f4a1');
    expect(emojiKeyFor('🎉')).toBe('1f389');
    expect(coerceToBundled('💡')).toBe('💡');
    expect(coerceToBundled('🎉')).toBe('🎉');
    expect(resolveFluentEmoji('💡').assetUrl).toContain('fluent-3d/1f4a1.png');
    expect(resolveFluentEmoji('🎉').assetUrl).toContain('fluent-3d/1f389.png');
  });

  it('coerceToBundled always returns an emoji backed by one of the 112 bundled keys', () => {
    const samples = ['🏦', '🛒', '🎉', '🧘', '🚗', '👨‍👩‍👧', '🧾', '🦄', '🎹', '🏋🏽‍♂️', '🕌', '', '   '];
    for (const s of samples) {
      const coerced = coerceToBundled(s);
      const key = emojiKeyFor(coerced);
      expect(key, `expected bundled key for ${JSON.stringify(s)} -> ${coerced}`).not.toBeNull();
      expect(FLUENT_3D_KEYS.has(key!)).toBe(true);
    }
    expect(coerceToBundled('🦄')).toBe(DEFAULT_BUNDLED_EMOJI);
  });
});
