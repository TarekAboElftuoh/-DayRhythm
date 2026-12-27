import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAiAccount, releaseAiAccount, switchAiAccount } from './accountScope';
import { learnFromProposal } from './learnFromProposal';

vi.mock('../../firebase/core', () => ({ db: {} }));

const command = { tool: 'confirmed_proposal', args: { taskActions: [{ operation: 'create', title: 'الورشة' }] } };

afterEach(() => releaseAiAccount());

describe('learning from a confirmed proposal', () => {
  it('offers only edited or corrected changes, and only to the live account', () => {
    switchAiAccount('owner', () => () => undefined);
    const owner = getAiAccount();
    expect(learnFromProposal(owner, 'الورشة', command)).toBeUndefined();
    expect(learnFromProposal(owner, 'لأ قصدي الباب', command)).toMatchObject({ kind: 'correction', command });
    expect(learnFromProposal(owner, 'الباب', command, true)).toMatchObject({ kind: 'edit' });
    switchAiAccount('other', () => () => undefined);
    expect(learnFromProposal(owner, 'الباب', command, true)).toBeUndefined();
    switchAiAccount('', () => () => undefined);
    expect(learnFromProposal(getAiAccount(), 'الباب', command, true)).toBeUndefined();
  });
});
