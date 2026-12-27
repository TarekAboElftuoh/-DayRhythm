import { expect, it, vi } from 'vitest';
import type { MedicationItem } from '../../types/rhythm/integrations';
import { sanitizeMedicationProposal } from '../../services/geminiSanitizer/medicationProposal';
import { planDoseProposal } from './doseActions';

import { useMedicationProposalExecutor } from './proposalHandler';
import { dismissActiveAlarmInCloud } from '../../services/cloudStateService';

vi.mock('react', () => ({ useCallback: (callback: unknown) => callback }));
vi.mock('../../services/cloudStateService', () => ({ dismissActiveAlarmInCloud: vi.fn() }));

const med: MedicationItem = { id: 'm', name: 'med', time24: '09:00', doseNote: '', takenDateKey: '', calendarEventId: '',
  packSize: 30, remainingDoses: 5 };
const today = '2026-12-23';
const now = new Date(today + 'T10:00Z');
const plan = (action: Parameters<typeof planDoseProposal>[1], target = med) => planDoseProposal(target, action, today, now, 'UTC');

it('forwards historical date and refunds just that dose without closing a live alarm', () => {
  const dateIso = '2026-12-22';
  const action = sanitizeMedicationProposal({ operation: 'mark_taken', name: 'med', dateIso });
  expect(action?.dateIso).toBe(dateIso);
  const { updated, alerts } = plan(action!);
  expect(alerts).toEqual([]);
  expect(updated.remainingDoses).toBe(4);
  expect(updated.doseLog?.[dateIso]).toEqual(['09:00']);
  expect(updated.doseLedger).toBeUndefined();
  expect(plan({ operation: 'undo_dose', name: 'med', dateIso }, updated).updated.remainingDoses).toBe(5);
});

it('skips without charging or sending a take confirmation and supports undo', () => {
  const { updated, alerts } = plan({ operation: 'skip_dose', name: 'med' });
  expect(updated.skippedDoseLog?.[today]).toEqual(['09:00']);
  expect(updated.remainingDoses).toBe(5);
  expect(alerts).toEqual([expect.objectContaining({ skip: true })]);
  expect(plan({ operation: 'undo_dose', name: 'med' }, updated).updated.skippedDoseLog?.[today]).toBeUndefined();
});

it('adds packs to leftovers and caps stock', () => {
  const refill = { operation: 'refill', name: 'med' } as const;
  expect(plan(refill).updated.remainingDoses).toBe(35);
  expect(plan({ ...refill, packs: 20 }).updated.remainingDoses).toBe(500);
  expect(plan({ ...refill, packs: 0 }).updated).toBe(med);
});

it.each(['2026-02-30','2026-12-24','2026-11-22','bad'])('rejects date %s', dateIso => {
  expect(plan({ operation: 'mark_taken', dateIso, name: 'med' }).updated).toBe(med);
});
it('does not guess an ambiguous dose or substitute an invalid dose', () => {
  expect(plan({ operation: 'skip_dose', name: 'med' }, { ...med, times24: ['09:00','21:00'] }).alerts).toEqual([]);
  expect(plan({ operation: 'mark_taken', name: 'med', time24: '15:00' }).updated).toBe(med);
});

it('handles approved skip, undo and refill without a take signal or duplicate alarm dismissal', async () => {
  let rows = [med];
  const cleanup = vi.fn();
  const persist = vi.fn();
  const execute = useMedicationProposalExecutor({
    activeTimeZone: 'UTC', getEffectiveUid: () => 'uid', clientIdRef: { current: 'client' },
    onMedicationConfirmedAlertCleanup: cleanup, showToast: vi.fn(), persistAndSyncMedications: persist,
    setMedications: update => { rows = typeof update === 'function' ? update(rows) : update; },
  });
  const invalid = { operation: 'refill', name: 'med', prayerDurations: {} } as const;
  expect(await execute([invalid])).toEqual([]);
  expect(persist).not.toHaveBeenCalled();
  const results = await execute([{ operation: 'skip_dose', name: 'med' }, { operation: 'undo_dose', name: 'med' },
    { operation: 'refill', name: 'med' }]);
  expect(results.map(r => r.status)).toEqual(['skipped','undone','refilled']);
  expect(cleanup).toHaveBeenCalledWith('m', undefined, true, expect.any(String));
  expect(dismissActiveAlarmInCloud).toHaveBeenCalledOnce();
  expect(persist).toHaveBeenCalledOnce();
  expect(rows[0].remainingDoses).toBe(35);
});
