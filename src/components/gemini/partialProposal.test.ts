import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import type { PersistedChatMessage } from '../../types/dayrhythm';
import { useProposalActions } from './useProposalActions';

describe('confirming a mixed card twice', () => {
  it('does not repeat the parts that already ran', async () => {
    const hydrationActions = vi.fn();
    const focusActions = vi.fn(() => { throw new Error('وقت الصلاة نشط الآن'); });
    let messages: PersistedChatMessage[] = [{
      id: 'm', role: 'model', mode: 'chat', text: 'x',
      pendingProposal: {
        summaryAr: 'x', status: 'pending', actions: [],
        hydrationActions: [{ operation: 'add_cups', cups: 2 }], focusActions: [{ operation: 'start', minutes: 25 }],
      },
    }];
    let confirm: ReturnType<typeof useProposalActions>['handleConfirmProposal'] | undefined;
    const Probe = () => {
      confirm = useProposalActions({
        lifeProfile: DEFAULT_LIFE_PROFILE, runtimeActions: { hydrationActions, focusActions },
        onChangeMessages: (next) => { messages = typeof next === 'function' ? next(messages) : next; },
        onApplyProfileUpdates: vi.fn(), onExecuteMemoryActions: vi.fn(), onExecuteCalendarActions: vi.fn(),
        onExecuteTaskActions: vi.fn(), onExecuteMedicationActions: vi.fn(), onExecuteCreativeActions: vi.fn(),
      }).handleConfirmProposal;
      return null;
    };
    renderToStaticMarkup(createElement(Probe));
    await confirm!('m', messages[0].pendingProposal!);
    expect(messages[0].pendingProposal?.hydrationActions).toBeUndefined();
    await confirm!('m', messages[0].pendingProposal!);
    expect(hydrationActions).toHaveBeenCalledOnce();
    expect(focusActions).toHaveBeenCalledTimes(2);
  });
});
