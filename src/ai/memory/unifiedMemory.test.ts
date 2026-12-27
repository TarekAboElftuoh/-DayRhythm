import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { releaseAiAccount, switchAiAccount } from './accountScope';
import { startAccountMemorySync } from './sync';
import { getCloudMemories } from '../memoryStore';
import { extractMemorySuggestion, refuseMemorySuggestion } from './suggestions';
import { getDismissedSuggestions } from './dismissedSuggestions';
import { findGhostRowIds } from './ghostCleanup';
import { conflictsWithSettings } from './settingsConflicts';
import { applyMemoryActions, mirrorMemoryRules } from '../../app/memoryRuleActions';
import { buildChatSystemInstruction } from '../../services/gemini/chatPromptBuilder';
import type { ChatRequestPayload } from '../../services/gemini/config';
import { DEFAULT_LIFE_PROFILE } from '../../engines/rhythm/constants';
import type { MemoryItem, PendingProposal } from '../../types/dayrhythm';

const fake = vi.hoisted(() => ({
  listen: new Map<string, Array<(snap: unknown) => void>>(),
  writes: new Map<string, Record<string, unknown>>(),
}));

vi.mock('../../firebase/core', () => ({ db: {} }));
vi.mock('../../firebase/memoriesRepo', () => ({
  sanitizeMemoryItem: (item: unknown) => item,
  sanitizeMemoryId: (id: string) => id,
}));
vi.mock('firebase/firestore', () => ({
  collection: (base: string, ...parts: string[]) => [base, ...parts].join('/'),
  doc: (base: string | object, ...parts: string[]) => [...(typeof base === 'string' ? [base] : []), ...parts].join('/'),
  onSnapshot: (path: string, ...args: unknown[]) => {
    const next = (typeof args[0] === 'function' ? args[0] : args[1]) as (snap: unknown) => void;
    fake.listen.set(path, [...(fake.listen.get(path) ?? []), next]);
    return () => undefined;
  },
  setDoc: async (path: string, value: Record<string, unknown>) => {
    fake.writes.set(path, { ...fake.writes.get(path), ...value });
  },
  deleteDoc: async (path: string) => { fake.writes.delete(path); },
  serverTimestamp: () => 123,
}));

const rule = (id: string, ruleText: string): MemoryItem => ({ id, ruleText, category: 'general', source: 'user' });
const OLD = 'القهوة بعد العصر مسموحة';
const NEW = 'القهوة قبل العصر بس';

function deliver(path: string, docs: Record<string, Record<string, unknown>>, data?: Record<string, unknown>) {
  const snap = {
    docs: Object.entries(docs).map(([id, value]) => ({ id, data: () => value })),
    data: () => data,
    metadata: { fromCache: false },
  };
  for (const next of fake.listen.get(path) ?? []) next(snap);
}

/** Signed-in account whose store already mirrors `rules`. */
function boot(rules: MemoryItem[]) {
  switchAiAccount('u', startAccountMemorySync);
  deliver('users/u/ai_memory', Object.fromEntries(rules.map((r) => [`legacy_${r.id}`, { kind: 'rule', text: r.ruleText, createdAt: 1 }])));
  deliver('users/u', {}, { memories: rules });
}

const prompt = (memories: MemoryItem[], extra: Partial<ChatRequestPayload> = {}) =>
  buildChatSystemInstruction({ message: 'القهوة', memories, ...extra }).systemInstruction;

const proposal = (status: PendingProposal['status'] = 'pending'): PendingProposal => ({
  summaryAr: 'أفتكر', actions: [], status,
  memoryActions: [{ operation: 'add', category: 'general', ruleText: NEW }],
});

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
  vi.stubGlobal('indexedDB', { deleteDatabase: vi.fn() });
  fake.listen.clear();
  fake.writes.clear();
});

afterEach(() => {
  releaseAiAccount();
  vi.unstubAllGlobals();
});

describe('one memory store', () => {
  it('drops a deleted rule from the prompt and never re-migrates it from a stale list', () => {
    boot([rule('a', OLD)]);
    expect(prompt([rule('a', OLD)])).toContain(OLD);
    mirrorMemoryRules([rule('a', OLD)], []);
    deliver('users/u', {}, { memories: [rule('a', OLD)] });
    deliver('users/u/ai_memory', {});
    expect(prompt([])).not.toContain(OLD);
    expect(getCloudMemories()).toEqual([]);
    expect(fake.writes.has('users/u/ai_memory/legacy_a')).toBe(false);
  });

  it('sends only the new text after an edit', () => {
    boot([rule('a', OLD)]);
    const next = applyMemoryActions([rule('a', OLD)],
      [{ operation: 'update', memoryId: 'a', category: 'general', ruleText: NEW }], ['unused']);
    mirrorMemoryRules([rule('a', OLD)], next);
    const out = prompt(next);
    expect(out).toContain(NEW);
    expect(out).not.toContain(OLD);
    expect(getCloudMemories()).toMatchObject([{ id: 'legacy_a', text: NEW, createdAt: 1 }]);
  });

  it('accepts the store id that search_memory returns, and never adds on update', () => {
    const list = [rule('a', OLD)];
    const act = (operation: 'update' | 'remove', memoryId?: string) =>
      applyMemoryActions(list, [{ operation, memoryId, category: 'general', ruleText: NEW }], ['unused']);
    expect(act('update', 'legacy_a').map((m) => m.ruleText)).toEqual([NEW]);
    expect(act('remove', 'legacy_a')).toEqual([]);
    expect(act('update')).toEqual(list);
  });

  it('ignores a stale mirrored copy edited on another device', () => {
    boot([rule('a', OLD)]);
    expect(prompt([rule('a', NEW)])).not.toContain(OLD);
    expect(getCloudMemories()[0].text).toBe(NEW);
  });

  it('dismisses only old orphaned copies', () => {
    const rows = [
      { id: 'legacy_gone', createdAt: 1 }, { id: 'legacy_kept', createdAt: 1 },
      { id: 'legacy_fresh', createdAt: 200 }, { id: 'm_own', createdAt: 1 },
    ];
    expect(findGhostRowIds(rows, new Set(['kept']), 100)).toEqual(['legacy_gone']);
  });
});

describe('live settings win', () => {
  const lifeProfile = { ...DEFAULT_LIFE_PROFILE, weightKg: 80, sleepTargetMinutes: 450, fastingDays: [1] };

  it('keeps a conflicting rule out of the memory block', () => {
    const rules = [rule('w', 'وزني ٩٥ كيلو'), rule('f', 'بصوم الخميس'), rule('ok', 'بصوم الاتنين')];
    boot(rules);
    const settingsSnapshot = { lifeProfile } as unknown as ChatRequestPayload['settingsSnapshot'];
    const out = prompt(rules, { message: 'وزني وصيامي', settingsSnapshot });
    expect(out).not.toContain('وزني ٩٥');
    expect(out).not.toContain('بصوم الخميس');
    expect(out).toContain('بصوم الاتنين');
  });

  it('leaves goals, negations and unrelated rules alone', () => {
    for (const text of [
      'عايز وزني يبقى 70', 'عايز يبقى وزني 70', 'مش بصوم الخميس', 'بنام بعد العشا', 'بنام 2 ساعة الضهر',
      'بصوم تلات ايام في الشهر', 'بصوم يوم واحد في الاسبوع', 'بصوم اربع ايام', 'بصوم الأيام البيض',
      'بشرب 1 لتر ميه في الجيم كل يوم',
    ]) {
      expect(conflictsWithSettings(text, { ...lifeProfile, dailyWaterTargetMl: 3000 }), text).toBe(false);
    }
    expect(conflictsWithSettings('بنام 5 ساعات', lifeProfile)).toBe(true);
    expect(conflictsWithSettings('بشرب 1.5 لتر ميه كل يوم', { dailyWaterTargetMl: 3000 })).toBe(true);
  });
});

describe('learned examples', () => {
  it('reach the prompt on a busy day', () => {
    boot([]);
    deliver('users/u/style_examples', {
      e1: { in: 'خلي الجيم بدري', tool: 'confirmed_proposal', args: { taskActions: [] }, kind: 'edit', updatedAtMs: 1 },
    });
    expect(prompt([], { contextSummary: 'س'.repeat(2700) })).toContain('خلي الجيم بدري');
  });
});

describe('inline memory suggestion', () => {
  it('stays out of the store until accepted', () => {
    boot([]);
    expect(extractMemorySuggestion(proposal())).toEqual({ texts: [NEW], state: 'suggested' });
    expect(getCloudMemories()).toEqual([]);
    const next = applyMemoryActions([], proposal().memoryActions!, ['s1']);
    mirrorMemoryRules([], next);
    expect(getCloudMemories()).toMatchObject([{ id: 'legacy_s1', text: NEW }]);
    expect(extractMemorySuggestion(proposal('confirmed'))?.state).toBe('accepted');
  });

  it('remembers «لأ» without creating a memory row', () => {
    boot([]);
    refuseMemorySuggestion(proposal());
    expect(extractMemorySuggestion(proposal('cancelled'))?.state).toBe('dismissed');
    expect(getDismissedSuggestions()).toEqual([NEW]);
    expect(getCloudMemories()).toEqual([]);
    const [marker] = [...fake.writes.values()];
    expect(marker).not.toHaveProperty('text');
    expect(marker.status).toBe('dismissed');
  });

  it('is not offered for mixed or non-add proposals', () => {
    expect(extractMemorySuggestion({ ...proposal(), appSettings: {} })).toBeNull();
    expect(extractMemorySuggestion({
      ...proposal(), memoryActions: [{ operation: 'remove', category: 'general', ruleText: NEW }],
    })).toBeNull();
    refuseMemorySuggestion(proposal('confirmed'));
    expect(getDismissedSuggestions()).toEqual([]);
  });
});
