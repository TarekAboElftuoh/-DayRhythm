import { describe, expect, it, vi } from 'vitest';
import type { SetStateAction } from 'react';
import { collectProposalFragments } from '../../ai/registry';
import type { MedicationActionProposal, MedicationItem } from '../../types/dayrhythm';
import { useMedicationProposalExecutor } from './proposalHandler';

vi.mock('react', () => ({ useCallback: (callback: unknown) => callback }));

const initial: MedicationItem = {
  id: 'm1', name: 'Medication', time24: '08:00', times24: ['08:00'],
  takenDateKey: '', doseNote: '', calendarEventId: '', packSize: 30, stripSize: 10,
};
const settings = {
  doseAnchors: { '08:00': { ref: 'wake', edge: 'after', offsetMin: 15 } },
  packSize: 48,
  stripSize: 12,
} satisfies Partial<MedicationItem>;
const action = (operation: 'add' | 'update', fields: Partial<MedicationActionProposal> = {}): MedicationActionProposal =>
  ({ operation, name: initial.name, ...fields });

function setup(medications: MedicationItem[] = []) {
  const persist = vi.fn();
  const execute = useMedicationProposalExecutor({
    activeTimeZone: 'Africa/Cairo',
    setMedications: (previous: SetStateAction<MedicationItem[]>) => {
      medications = typeof previous === 'function' ? previous(medications) : previous;
    },
    persistAndSyncMedications: persist,
    showToast: vi.fn(),
  });
  return { execute, persist, saved: () => medications[0] };
}

describe('medication proposal save paths', () => {
  it.each([
    { operation: 'add', existing: [] },
    { operation: 'add', existing: [initial] },
    { operation: 'update', existing: [initial] },
  ] satisfies Array<{ operation: 'add' | 'update'; existing: MedicationItem[] }>)(
    'saves all fields for $operation with existing medications $existing',
    async ({ operation, existing }) => {
      const { execute, persist, saved } = setup(existing);
      await execute([action(operation, { times24: ['08:00'], totalDoses: 96, ...settings })]);
      expect(saved()).toMatchObject({ ...settings, times24: ['08:00'], totalDoses: 96 });
      expect(persist).toHaveBeenCalledWith([saved()], undefined);
    },
  );

  it('keeps stored anchor and sizes on stock-only updates and clears explicitly removed anchors', async () => {
    const { execute, saved } = setup([{ ...initial, ...settings }]);
    await execute([action('update', { totalDoses: 72 })]);
    expect(saved()).toMatchObject(settings);
    await execute([action('update', { doseAnchors: {} })]);
    expect(saved().doseAnchors).toBeUndefined();
  });

  it('edits the selected medication when an earlier row has the same name', async () => {
    const second = { ...initial, id: 'm2', time24: '', times24: [], doseNote: 'legacy', calendarEventId: 'event-2' };
    const { execute, persist } = setup([initial, second]);
    await execute([action('update', { medicationId: 'm2', remainingDoses: 4 })]);
    expect(persist).toHaveBeenCalledWith([initial, expect.objectContaining({
      id: 'm2', time24: '', remainingDoses: 4, doseNote: 'legacy', calendarEventId: 'event-2',
    })], undefined);
  });

  it('clamps sizes and discards anchors for removed dose keys', async () => {
    const { execute, saved } = setup([{ ...initial, ...settings }]);
    await execute([action('update', { times24: ['20:00'], packSize: 0, stripSize: 101 })]);
    expect(saved()).toMatchObject({ times24: ['20:00'], packSize: 1, stripSize: 100 });
    expect(saved().doseAnchors).toBeUndefined();
  });
});

describe('Gemini medication proposals', () => {
  const collect = (...medicationActions: unknown[]) =>
    collectProposalFragments([{ name: 'propose_medication_actions', args: { medicationActions } }], {
      fallbackDateIso: '2026-12-09',
    }).medicationActions;

  it('sanitizes add and update before execution', async () => {
    const proposals = collect(
      {
        operation: 'add', name: initial.name, times24: ['08:00'], packSize: 501, stripSize: 0,
        doseAnchors: [
          { time24: '08:00', ref: 'wake', edge: 'after', offsetMin: 13 },
          { time24: '20:00', ref: 'sleep', edge: 'before', offsetMin: 15 },
        ],
      },
      {
        operation: 'update', name: initial.name, packSize: 24.4, stripSize: 6,
        doseAnchors: { '08:00': { ref: 'wake', edge: 'before', offsetMin: 15 } },
      },
    );
    expect(proposals).toMatchObject([
      { doseAnchors: settings.doseAnchors, packSize: 500, stripSize: 1 },
      { doseAnchors: undefined, packSize: 24, stripSize: 6 },
    ]);
    const { execute, saved } = setup();
    await execute(proposals ?? []);
    expect(saved()).toMatchObject({ doseAnchors: settings.doseAnchors, packSize: 24, stripSize: 6, times24: ['08:00'] });
  });

  it('passes anchor-only updates against stored time keys and preserves explicit clears', () => {
    expect(collect(action('update', settings), action('update', { doseAnchors: {} }))).toMatchObject([
      settings, { doseAnchors: {} },
    ]);
  });
});
