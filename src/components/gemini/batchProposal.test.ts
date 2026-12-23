import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import {
  bindUndoExecutors, clearUndoLog, getUndoEntry, medicationSteps, recordUndo, runUndo, taskSteps, waterSteps,
} from '../../app/aiUndoLog';
import { getAiAccount } from '../../ai/memory/accountScope';
import type { DayTask, MedicationActionProposal, PendingProposal, PersistedChatMessage } from '../../types/dayrhythm';
import { ProposalConfirmBlock } from './ProposalConfirmBlock';
import { NON_UNDOABLE_NOTE_AR } from './ProposalConfirmParts';
import { countSelectableRows, selectProposal, SETTINGS_ROW, toggleRow } from './proposalSelection';
import { hasUndoableProposalAction } from './proposalUndoability';
import { useProposalActions } from './useProposalActions';

const card = (): PendingProposal => ({
  summaryAr: 'خطة', status: 'pending',
  actions: [
    { operation: 'create', title: 'أ', dateIso: '2027-01-01', startTime24: '10:00' },
    { operation: 'create', title: 'ب', dateIso: '2027-01-01', startTime24: '11:00' },
  ],
  taskActions: [{ operation: 'create', title: 'مهمة' }],
});

function harness(proposal: PendingProposal) {
  let messages: PersistedChatMessage[] = [{ id: 'm', role: 'model', mode: 'chat', text: 'x', pendingProposal: proposal }];
  const calendar = vi.fn(async (actions: PendingProposal['actions']) => ({
    googleSynced: true,
    results: actions.map((a) => ({ id: `ev-${a.title}`, title: a.title, operation: a.operation, status: 'ok' })),
  }));
  const task = vi.fn(async (actions: NonNullable<PendingProposal['taskActions']>) => ({
    googleSynced: true,
    results: actions.map((a) => ({ id: a.taskId ?? 't1', title: a.title, operation: a.operation, status: 'ok' })),
  }));
  let api!: ReturnType<typeof useProposalActions>;
  const render = () => renderToStaticMarkup(createElement(() => {
    api = useProposalActions({
      lifeProfile: DEFAULT_LIFE_PROFILE,
      onChangeMessages: (next) => { messages = typeof next === 'function' ? next(messages) : next; },
      onApplyProfileUpdates: vi.fn(), onExecuteMemoryActions: vi.fn(), onExecuteCalendarActions: calendar,
      onExecuteTaskActions: task, onExecuteMedicationActions: vi.fn(), onExecuteCreativeActions: vi.fn(),
    });
    return null;
  }));
  render();
  return {
    calendar, task, render,
    stored: () => messages[0].pendingProposal!,
    confirm: (p: PendingProposal) => api.handleConfirmProposal('m', p),
  };
}

afterEach(() => { clearUndoLog(); vi.unstubAllGlobals(); });

describe('per-row selection', () => {
  it('drops only the unticked rows and leaves the source indices alone', () => {
    const source = { ...card(), profileUpdates: { weightKg: 80 } };
    const picked = selectProposal(source, new Set(['actions:0', SETTINGS_ROW]));
    expect(picked.actions.map((a) => a.title)).toEqual(['ب']);
    expect(picked.taskActions).toHaveLength(1);
    expect(picked.profileUpdates).toBeUndefined();
    expect(source.actions).toHaveLength(2);
    expect([...toggleRow(toggleRow(new Set(), 'actions:1'), 'actions:1')]).toEqual([]);
  });

  it('shows one checkbox per row on a batch and none on a single change', () => {
    const block = (proposal: PendingProposal) => renderToStaticMarkup(createElement(ProposalConfirmBlock, {
      msgId: 'm', proposal, lifeProfile: DEFAULT_LIFE_PROFILE, needsAuth: false, language: 'ar',
      executingProposalId: null, onConfirm: vi.fn(), onCancel: vi.fn(),
    }));
    expect(block(card()).match(/type="checkbox"/g)).toHaveLength(3);
    expect(block({ ...card(), taskActions: [], actions: card().actions.slice(0, 1) })).not.toContain('type="checkbox"');
  });

  it('never cuts a name or a time on a crowded medication row', () => {
    const html = renderToStaticMarkup(createElement(ProposalConfirmBlock, {
      msgId: 'm', lifeProfile: DEFAULT_LIFE_PROFILE, needsAuth: false, language: 'ar',
      executingProposalId: null, onConfirm: vi.fn(), onCancel: vi.fn(),
      proposal: {
        ...card(),
        medicationActions: [{
          operation: 'add', name: 'أوجمنتين أقراص ألف مللي', times24: ['06:00', '12:00', '18:00', '23:30'], minimumDoseIntervalMinutes: 360,
        }],
      },
    }));
    expect(html).toContain('أوجمنتين أقراص ألف مللي');
    expect(html).toContain('360');
    expect(html).not.toContain('truncate');
  });

  it('refuses to run when every row is unticked', async () => {
    const h = harness(card());
    const none = selectProposal(card(), new Set(['actions:0', 'actions:1', 'taskActions:0']));
    expect(countSelectableRows(none)).toBe(0);
    await h.confirm(none);
    expect(h.calendar).not.toHaveBeenCalled();
    expect(h.task).not.toHaveBeenCalled();
    expect(h.stored().status).toBe('pending');
  });
});

describe('selective apply', () => {
  it('runs the ticked rows and confirms a card holding only those', async () => {
    const h = harness(card());
    await h.confirm(selectProposal(h.stored(), new Set(['actions:0'])));
    expect(h.calendar.mock.calls[0][0].map((a) => a.title)).toEqual(['ب']);
    expect(h.stored().status).toBe('confirmed');
    expect(h.stored().actions.map((a) => a.title)).toEqual(['ب']);
  });

  it('counts every row that ran once the card is finished, whatever was unticked before', async () => {
    const h = harness(card());
    const deselected = new Set(['actions:0']);
    await h.confirm(selectProposal(h.stored(), deselected));
    expect(countSelectableRows(selectProposal(h.stored(), deselected))).toBe(2);
  });

  it('keeps unfinished lists unfiltered after a failure so the ticks still line up', async () => {
    const h = harness(card());
    h.calendar.mockRejectedValueOnce(new Error('لا'));
    await h.confirm(selectProposal(h.stored(), new Set(['actions:0'])));
    expect(h.stored().actions).toHaveLength(2);
  });
});

describe('one-tap undo', () => {
  it('reverts once, through the executors of the latest render', async () => {
    const h = harness(card());
    await h.confirm(h.stored());
    const fresh = harness(card()); // a re-render with new executor identities
    await Promise.all([runUndo('m'), runUndo('m')]);
    await runUndo('m');
    expect(h.calendar).toHaveBeenCalledTimes(1);
    expect(fresh.calendar).toHaveBeenCalledTimes(1);
    expect(fresh.calendar.mock.calls[0][0].map((a) => [a.operation, a.eventId])).toEqual([['delete', 'ev-ب'], ['delete', 'ev-أ']]);
    expect(getUndoEntry('m')).toMatchObject({ state: 'done', undone: 3, total: 3 });
  });

  it('keeps only the unfinished rows when an inverse fails, then finishes on retry', async () => {
    const h = harness(card());
    await h.confirm(h.stored());
    const calendar = vi.fn().mockRejectedValueOnce(new Error('انقطع'))
      .mockResolvedValue({ results: [{}, {}] });
    const task = vi.fn();
    bindUndoExecutors({ calendar, task, medication: vi.fn(), creative: vi.fn() });
    vi.stubGlobal('localStorage', {
      getItem: () => JSON.stringify([{ id: 't1', title: 'مهمة', createdAt: 1, updatedAtMs: 1 }]), setItem: () => {},
    });
    await runUndo('m');
    expect(getUndoEntry('m')).toMatchObject({ state: 'ready', undone: 1, error: 'انقطع' });
    await runUndo('m');
    expect(task).toHaveBeenCalledTimes(1);
    expect(getUndoEntry('m')).toMatchObject({ state: 'done', undone: 3 });
  });

  it('restores the previous task and skips rows it cannot safely revert', () => {
    const prev = { id: 't', title: 'قديم' } as DayTask;
    const before = new Map([['t', prev], ['r', { id: 'r', recurrence: { freq: 'daily' } } as DayTask]]);
    const steps = taskSteps([
      { id: 't', title: 'جديد', operation: 'update', status: 'updated' },
      { id: 'r', title: 'x', operation: 'complete', status: 'completed' },
      { id: 'gone', title: 'y', operation: 'update', status: 'updated' },
    ], before);
    expect(steps).toEqual([{ kind: 'task', actions: [{ operation: 'create', title: 'قديم', restore: prev }] }]);
  });

  const dose = (time24: string): MedicationActionProposal => ({ operation: 'mark_taken', name: 'دواء', medicationId: 'm1', time24 });
  const taken = { id: 'm1', name: 'دواء', operation: 'mark_taken', status: 'taken' };

  it('pairs two doses of one med, and gives up when a row was a no-op', () => {
    const acts = [dose('08:00'), dose('20:00')];
    expect(medicationSteps(acts, [taken, taken]).map((s) => s.actions[0])).toMatchObject([
      { operation: 'undo_dose', time24: '08:00' }, { operation: 'undo_dose', time24: '20:00' },
    ]);
    // 08:00 was already logged before the card: nothing may erase it.
    expect(medicationSteps(acts, [taken])).toEqual([]);
  });

  it('still reverts older rows when a newer kind fails, and counts no no-op', async () => {
    recordUndo('m', getAiAccount(), 3, [
      ...taskSteps([{ id: 't1', title: 'مهمة', operation: 'create', status: 'created' }], new Map()),
      ...medicationSteps([dose('08:00')], [taken]),
      ...waterSteps([{ operation: 'add_cups', cups: 2 }]),
    ]);
    const task = vi.fn();
    bindUndoExecutors({
      calendar: vi.fn(), task, medication: vi.fn(async () => []), creative: vi.fn(),
      water: () => { throw new Error('لا يوجد كوب مسجل'); },
    });
    vi.stubGlobal('localStorage', {
      getItem: () => JSON.stringify([{ id: 't1', title: 'مهمة', createdAt: 1, updatedAtMs: 1 }]), setItem: () => {},
    });
    await runUndo('m');
    expect(task).toHaveBeenCalledTimes(1);
    expect(getUndoEntry('m')).toMatchObject({ state: 'ready', undone: 1, error: 'لا يوجد كوب مسجل' });
    expect(getUndoEntry('m')!.steps.map((s) => s.kind)).toEqual(['water']);
  });

  it('labels non-undoable proposals clearly before and after confirmation', () => {
    const settingsOnly: PendingProposal = {
      summaryAr: 'تحديث الوزن',
      status: 'pending',
      actions: [],
      profileUpdates: { weightKg: 82 },
    };
    expect(hasUndoableProposalAction(settingsOnly)).toBe(false);
    expect(hasUndoableProposalAction(card())).toBe(true);

    const renderBlock = (proposal: PendingProposal) => renderToStaticMarkup(createElement(ProposalConfirmBlock, {
      msgId: 'm-noundo', proposal, lifeProfile: DEFAULT_LIFE_PROFILE, needsAuth: false, language: 'ar',
      executingProposalId: null, onConfirm: vi.fn(), onCancel: vi.fn(),
    }));
    expect(renderBlock(settingsOnly)).toContain(NON_UNDOABLE_NOTE_AR);
    expect(renderBlock({ ...settingsOnly, status: 'confirmed' })).toContain(NON_UNDOABLE_NOTE_AR);
    expect(renderBlock(card())).not.toContain(NON_UNDOABLE_NOTE_AR);
  });
});
