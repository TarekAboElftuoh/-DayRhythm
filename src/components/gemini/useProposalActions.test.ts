import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PendingProposal, PersistedChatMessage } from '../../types/dayrhythm';
import { formatQueuedProposalNote, useProposalActions } from './useProposalActions';

vi.mock('../../firebase/core', () => ({ db: {} }));

const proposal: PendingProposal = {
  status: 'pending',
  summaryAr: 'إضافة اجتماع',
  actions: [{ operation: 'create', title: 'اجتماع', dateIso: '2026-12-24', startTime24: '14:00', durationMinutes: 30 }],
};

async function confirmCalendarProposal(
  result: { googleSynced: boolean; results: []; queued?: boolean; queueReason?: 'offline' | 'auth' },
  online = true,
) {
  vi.stubGlobal('navigator', { get onLine() { return online; } });
  let messages: PersistedChatMessage[] = [{
    id: 'm-1',
    role: 'model',
    mode: 'chat',
    text: 'سأضيف الاجتماع.',
    pendingProposal: proposal,
  }];
  let actions: ReturnType<typeof useProposalActions> | undefined;
  const Probe = () => {
    actions = useProposalActions({
      lifeProfile: {} as never,
      onApplyProfileUpdates: vi.fn(),
      onExecuteMemoryActions: vi.fn(),
      onExecuteCalendarActions: vi.fn(async () => result),
      onExecuteTaskActions: vi.fn(async () => ({ googleSynced: true, results: [] })),
      onExecuteMedicationActions: vi.fn(async () => []),
      onExecuteCreativeActions: vi.fn(async () => []),
      onChangeMessages: (next) => {
        messages = typeof next === 'function' ? next(messages) : next;
      },
    });
    return null;
  };
  renderToStaticMarkup(React.createElement(Probe));
  await actions?.handleConfirmProposal('m-1', proposal);
  return messages[0];
}

describe('useProposalActions queued calendar reason', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('shows expired Google session copy instead of offline copy when queueReason is auth', async () => {
    const msg = await confirmCalendarProposal({ googleSynced: false, results: [], queued: true, queueReason: 'auth' }, true);
    expect(msg.text).toContain('انتهت جلسة Google');
    expect(msg.text).not.toContain('لا يوجد اتصال بالإنترنت');
    expect(msg.pendingProposal?.status).toBe('confirmed');
  });

  it('does not show offline copy when online and queueReason is omitted', async () => {
    const msg = await confirmCalendarProposal({ googleSynced: false, results: [], queued: true }, true);
    expect(msg.text).toContain('انتهت جلسة Google');
    expect(msg.text).not.toContain('لا يوجد اتصال بالإنترنت');
  });

  it('shows offline copy when queueReason is offline', async () => {
    const msg = await confirmCalendarProposal({ googleSynced: false, results: [], queued: true, queueReason: 'offline' }, false);
    expect(msg.text).toContain('لا يوجد اتصال بالإنترنت');
    expect(formatQueuedProposalNote(null)).toBe('');
  });
});
