import { afterEach, describe, expect, it, vi } from 'vitest';
import { releaseAiAccount, switchAiAccount, getAiAccount } from '../../../ai/memory/accountScope';
import { saveStyleDraft } from './StyleAliasStep';

const writes = vi.hoisted(() => ({ alias: vi.fn(async () => true), tone: vi.fn() }));
vi.mock('../../../ai/memory/aliasStore', () => ({
  canSaveAlias: (phrase: string) => !phrase.includes('2026'),
  saveAlias: writes.alias,
}));
vi.mock('../../../ai/memory/styleStore', () => ({ getStyleTone: () => undefined, setStyleTone: writes.tone }));

afterEach(() => {
  releaseAiAccount();
  vi.clearAllMocks();
});

describe('saveStyleDraft', () => {
  it('writes nothing when any shortcut is refused or repeated', async () => {
    switchAiAccount('uid-a', () => () => undefined);
    for (const phrases of [{ water: 'ريقي', focus: 'يلا 2026-01-01' }, { water: 'يلا', focus: ' يلا ' }]) {
      expect(await saveStyleDraft({ tone: 'masri_warm', phrases }, getAiAccount())).toBe(false);
    }
    expect(writes.tone).not.toHaveBeenCalled();
    expect(writes.alias).not.toHaveBeenCalled();
    expect(await saveStyleDraft({ tone: 'masri_warm', phrases: { water: 'ريقي', focus: 'يلا' } }, getAiAccount())).toBe(true);
    expect(writes.tone).toHaveBeenCalledWith('masri_warm');
    expect(writes.alias).toHaveBeenCalledTimes(2);
  });
});
