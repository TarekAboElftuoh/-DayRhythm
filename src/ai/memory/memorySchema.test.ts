import { describe, expect, it } from 'vitest';
import {
  isHealthFactText,
  isMemoryExpired,
  legacyToStructured,
  sanitizeAiMemory,
  type AiMemory,
} from './memorySchema';
import { MEMORY_CHAR_BUDGET, rankMemories, RELEVANT_MEMORY_LIMIT } from './retrieval';
import { formatLearnedExamplesBlock, LEARNED_EXAMPLES_CHAR_BUDGET } from './styleStore';

function makeMemory(id: string, text: string, overrides: Partial<AiMemory> = {}): AiMemory {
  return {
    id,
    kind: 'rule',
    text,
    source: 'user',
    confidence: 0.8,
    createdAt: 100,
    lastUsedAt: 100,
    ...overrides,
  };
}

describe('memorySchema', () => {
  it('loads legacy rows with optional v2 fields omitted', () => {
    const parsed = sanitizeAiMemory('m1', { kind: 'rule', text: 'القهوة قبل العصر بس', createdAt: 10 });
    expect(parsed).toMatchObject({ id: 'm1', kind: 'rule', text: 'القهوة قبل العصر بس', createdAt: 10 });
    expect(parsed).not.toHaveProperty('pinned');
    expect(parsed).not.toHaveProperty('settingKey');
    expect(parsed).not.toHaveProperty('expiresAt');
  });

  it('preserves valid v2 optional fields and drops invalid ones', () => {
    const parsed = sanitizeAiMemory('m2', {
      kind: 'preference',
      text: 'وزني 80 كيلو',
      pinned: true,
      settingKey: 'weightKg',
      expiresAt: 999_999,
      updatedAtMs: 555,
      status: 'suggested',
    });
    expect(parsed).toMatchObject({
      pinned: true,
      settingKey: 'weightKg',
      expiresAt: 999_999,
      updatedAtMs: 555,
      status: 'suggested',
    });

    const invalid = sanitizeAiMemory('m3', {
      text: 'قاعدة عادية',
      pinned: 'yes',
      settingKey: 'unknownKey',
      expiresAt: -10,
    });
    expect(invalid).not.toHaveProperty('pinned');
    expect(invalid).not.toHaveProperty('settingKey');
    expect(invalid).not.toHaveProperty('expiresAt');
  });

  it('detects expired memories and health facts accurately', () => {
    expect(isMemoryExpired({ expiresAt: 500 }, 1000)).toBe(true);
    expect(isMemoryExpired({ expiresAt: 1500 }, 1000)).toBe(false);
    expect(isMemoryExpired({}, 1000)).toBe(false);

    expect(isHealthFactText('عندي حساسية من البنسلين')).toBe(true);
    expect(isHealthFactText('جرعة دواء الضغط صباحاً')).toBe(true);
    expect(isHealthFactText('أحب القراءة قبل النوم')).toBe(false);
  });

  it('converts legacy MemoryItem losslessly', () => {
    const row = legacyToStructured({ id: 'abc', ruleText: 'بصوم الإثنين', source: 'user' });
    expect(row).toMatchObject({ id: 'legacy_abc', kind: 'rule', text: 'بصوم الإثنين', source: 'user' });
  });
});

describe('Memory v2 injection budget (rankMemories)', () => {
  it('places pinned and correction memories before relevant ones', () => {
    const pool: AiMemory[] = [
      makeMemory('r1', 'القهوة قبل العصر بس', { kind: 'rule', lastUsedAt: 500 }),
      makeMemory('c1', 'لا تقترح اجتماعات الجمعة', { kind: 'correction', lastUsedAt: 200 }),
      makeMemory('p1', 'النوم بدري أولوية قصوى', { kind: 'fact', pinned: true, lastUsedAt: 100 }),
    ];
    const ranked = rankMemories('القهوة', undefined, 10, pool);
    expect(ranked[0].id).toBe('p1');
    expect(ranked[1].id).toBe('c1');
    expect(ranked[2].id).toBe('r1');
  });

  it('caps relevant non-priority rows to 6 and respects the 900-char budget', () => {
    const manyRules = Array.from({ length: 12 }, (_, idx) =>
      makeMemory(`r${idx}`, `قاعدة القهوة رقم ${idx + 1} قبل العصر`, { kind: 'rule' }),
    );
    const ranked = rankMemories('القهوة قبل العصر', undefined, 12, manyRules);
    expect(ranked.length).toBeLessThanOrEqual(RELEVANT_MEMORY_LIMIT);

    const longRules = Array.from({ length: 10 }, (_, idx) =>
      makeMemory(`l${idx}`, `قهوة ${idx} ${'أ'.repeat(170)}`, { pinned: idx < 2 }),
    );
    const budgeted = rankMemories('قهوة', undefined, 12, longRules, MEMORY_CHAR_BUDGET);
    const totalChars = budgeted.reduce((sum, item) => sum + Math.min(item.text.length, 180), 0);
    expect(totalChars).toBeLessThanOrEqual(MEMORY_CHAR_BUDGET);
    expect(budgeted.length).toBeLessThan(longRules.length);
  });

  it('exposes the 600-char budget constant for learned examples', () => {
    expect(LEARNED_EXAMPLES_CHAR_BUDGET).toBe(600);
    expect(formatLearnedExamplesBlock()).toBe('');
  });
});
