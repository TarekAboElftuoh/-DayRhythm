import { describe, expect, it } from 'vitest';
import { splitLeadingEmoji } from './blockDisplay';

describe('splitLeadingEmoji', () => {
  it('splits a plain emoji from the title', () => {
    expect(splitLeadingEmoji('📖 قراءة')).toEqual({ emoji: '📖', cleanTitle: 'قراءة' });
  });

  it('keeps variation selectors (✍️)', () => {
    expect(splitLeadingEmoji('✍️ كتابة')).toEqual({ emoji: '✍️', cleanTitle: 'كتابة' });
  });

  it('keeps ZWJ sequences whole', () => {
    expect(splitLeadingEmoji('👨‍👩‍👧 عائلة')).toEqual({ emoji: '👨‍👩‍👧', cleanTitle: 'عائلة' });
  });

  it('keeps regional indicator flags whole', () => {
    expect(splitLeadingEmoji('🇪🇬 مصر')).toEqual({ emoji: '🇪🇬', cleanTitle: 'مصر' });
  });

  it('falls back when there is no leading emoji', () => {
    expect(splitLeadingEmoji('تمرين')).toEqual({ emoji: '📌', cleanTitle: 'تمرين' });
    expect(splitLeadingEmoji('تمرين', '🔔')).toEqual({ emoji: '🔔', cleanTitle: 'تمرين' });
  });

  it('does not treat leading digits as emoji', () => {
    expect(splitLeadingEmoji('5 دقائق تنفس')).toEqual({ emoji: '📌', cleanTitle: '5 دقائق تنفس' });
  });

  it('handles emoji-only titles', () => {
    expect(splitLeadingEmoji('🏃')).toEqual({ emoji: '🏃', cleanTitle: '' });
  });
});
